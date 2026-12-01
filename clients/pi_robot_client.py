#!/usr/bin/env python3
"""
Raspberry Pi robot client: lets the phone app drive the real robot car.

Copy this file next to robot_hw.py from the arduino-robot-car-projects repo
(raspberry-pi/ folder) and run:

    SERVER=http://192.168.1.20:4000 python3 pi_robot_client.py

Every 0.2 s it collects commands from the server (forward, left, stop, speed ...)
and drives the motors, and every second it reports state, speed and the
ultrasonic distance back to the app. For safety the robot stops if no movement
command arrives for 1 s (the app repeats commands while a button is held), and
it refuses to drive forward when an obstacle is closer than 15 cm.
Standard library only (plus gpiozero via robot_hw.py).
"""
import json
import os
import time
import urllib.request

SERVER = os.environ.get("SERVER", "http://localhost:4000").rstrip("/")
DEVICE_ID = os.environ.get("DEVICE_ID", "robot-car")
API_KEY = os.environ.get("API_KEY", "")
SAFETY_CM = 15
COMMAND_TIMEOUT = 1.0


def call(method, path, body=None):
    req = urllib.request.Request(f"{SERVER}{path}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **({"X-API-Key": API_KEY} if API_KEY else {})})
    with urllib.request.urlopen(req, timeout=2) as r:
        return json.loads(r.read() or b"null")


class RobotController:
    """Turns app commands into motor actions. Hardware objects are passed in so it can be tested."""

    def __init__(self, robot, sensor=None, clock=time.monotonic):
        self.robot, self.sensor, self.clock = robot, sensor, clock
        self.state, self.speed, self.mode = "stopped", 60, "manual"
        self.last_move = 0.0

    def distance_cm(self):
        return round(self.sensor.distance * 100) if self.sensor is not None else None

    def apply(self, cmd):
        name, args = cmd.get("command"), cmd.get("args") or {}
        if name in ("forward", "backward", "left", "right"):
            self.state, self.last_move = name, self.clock()
        elif name == "stop":
            self.state = "stopped"
        elif name == "speed":
            self.speed = max(0, min(100, int(args.get("value", self.speed))))
        elif name == "mode" and args.get("value") in ("manual", "follow", "avoid"):
            self.mode = args["value"]

    def drive(self):
        d = self.distance_cm()
        if self.state != "stopped" and self.clock() - self.last_move > COMMAND_TIMEOUT:
            self.state = "stopped"                                   # app went quiet
        if self.state == "forward" and d is not None and d < SAFETY_CM:
            self.state = "stopped"                                   # obstacle
        s = self.speed / 100
        {"forward": lambda: self.robot.forward(s), "backward": lambda: self.robot.backward(s),
         "left": lambda: self.robot.left(s), "right": lambda: self.robot.right(s),
         "stopped": self.robot.stop}[self.state]()

    def telemetry(self):
        return {"state": self.state, "speed": self.speed, "mode": self.mode, "distance": self.distance_cm()}


def main():
    from robot_hw import make_distance_sensor, make_robot
    ctl = RobotController(make_robot(), make_distance_sensor())
    print(f"Robot client -> {SERVER} as '{DEVICE_ID}'. Ctrl+C to stop.")
    last_report = 0.0
    try:
        while True:
            try:
                for cmd in call("GET", f"/api/devices/{DEVICE_ID}/commands/next") or []:
                    ctl.apply(cmd)
                if time.monotonic() - last_report > 1:
                    data = {k: v for k, v in ctl.telemetry().items() if v is not None}
                    call("POST", f"/api/devices/{DEVICE_ID}/telemetry",
                         {"type": "robot-car", "name": "Robot Car", "data": data})
                    last_report = time.monotonic()
            except OSError as e:
                print("server not reachable:", e)
                ctl.state = "stopped"
            ctl.drive()
            time.sleep(0.2)
    except KeyboardInterrupt:
        pass
    finally:
        ctl.robot.stop()


if __name__ == "__main__":
    main()
