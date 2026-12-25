#!/usr/bin/env python3
"""
Raspberry Pi robot client: lets the phone app drive the real robot car.

Copy this file next to robot_hw.py from the arduino-robot-car-projects repo
(raspberry-pi/ folder) and run:

    SERVER=http://192.168.1.20:4000 python3 pi_robot_client.py

Every 0.2 s it collects commands from the server (forward, left, stop, speed ...),
and every second it reports state, speed and the ultrasonic distance to the app.

Modes:
  manual  drive with the app's buttons
  follow  drive towards whatever is 15-40 cm ahead, wait otherwise
  avoid   drive forward, and back up and turn when something is closer than 25 cm
Pressing STOP or any direction button always returns to manual.

Safety: the network runs in its own thread, so a slow or frozen server cannot hold
up the motor loop (20 times a second). The robot stops if a held button goes quiet
for 1 s, or in follow and avoid if the server goes quiet for 1 s. It refuses to
drive forward when an obstacle is closer than 15 cm.
Standard library only (plus gpiozero via robot_hw.py).
"""
import json
import os
import threading
import time
import urllib.request

SERVER = os.environ.get("SERVER", "http://localhost:4000").rstrip("/")
DEVICE_ID = os.environ.get("DEVICE_ID", "robot-car")
API_KEY = os.environ.get("API_KEY", "")
SAFETY_CM = 15
COMMAND_TIMEOUT = 1.0
LOOP_S = 0.05            # motor loop
POLL_S = 0.2             # ask the server for commands
FOLLOW_CM = 40
AVOID_CM = 25
BACKUP_S, TURN_S = 0.3, 0.4
MOVES = ("forward", "backward", "left", "right")


def call(method, path, body=None):
    req = urllib.request.Request(f"{SERVER}{path}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **({"X-API-Key": API_KEY} if API_KEY else {})})
    with urllib.request.urlopen(req, timeout=2) as r:
        return json.loads(r.read() or b"null")


class RobotController:
    """Turns app commands into motor actions. Hardware objects are passed in so it can be tested.
    The network thread calls apply() and heard_from_server(); the motor loop calls drive()."""

    def __init__(self, robot, sensor=None, clock=time.monotonic):
        self.robot, self.sensor, self.clock = robot, sensor, clock
        self.state, self.speed, self.mode = "stopped", 60, "manual"
        self.last_move = 0.0
        self.last_contact = clock()
        self.escape_from = None          # when the current back-up-and-turn started
        self.lock = threading.RLock()

    def distance_cm(self):
        return round(self.sensor.distance * 100) if self.sensor is not None else None

    def apply(self, cmd):
        if not isinstance(cmd, dict):
            return
        name, args = cmd.get("command"), cmd.get("args")
        value = args.get("value") if isinstance(args, dict) else None
        with self.lock:
            if name in MOVES:
                self._manual(name)
                self.last_move = self.clock()
            elif name == "stop":
                self._manual("stopped")
            elif name == "speed":
                try:
                    self.speed = max(0, min(100, int(value)))
                except (TypeError, ValueError, OverflowError):
                    pass                                             # keep the old speed
            elif name == "mode" and value == "manual":
                self._manual("stopped")
            elif name == "mode" and value in ("follow", "avoid") and self.sensor is not None:
                self.mode, self.state, self.escape_from = value, "stopped", None
                self.last_contact = self.clock()

    def _manual(self, state):
        self.mode, self.state, self.escape_from = "manual", state, None

    def heard_from_server(self):
        with self.lock:
            self.last_contact = self.clock()

    def _follow(self, d):
        return "forward" if SAFETY_CM <= d <= FOLLOW_CM else "stopped"

    def _avoid(self, d):
        now = self.clock()
        if self.escape_from is None:
            if d > AVOID_CM:
                return "forward"
            self.escape_from = now
        t = now - self.escape_from
        if t < BACKUP_S:
            return "backward"
        if t < BACKUP_S + TURN_S:
            return "right"
        self.escape_from = None
        return "stopped"                                             # look again on the next pass

    def drive(self):
        with self.lock:
            d, now = self.distance_cm(), self.clock()
            if self.mode == "manual":
                if self.state != "stopped" and now - self.last_move > COMMAND_TIMEOUT:
                    self.state = "stopped"                           # app went quiet
            elif d is None or now - self.last_contact > COMMAND_TIMEOUT:
                self._manual("stopped")                              # nobody could press STOP
            else:
                self.state = self._follow(d) if self.mode == "follow" else self._avoid(d)
            if self.state == "forward" and d is not None and d < SAFETY_CM:
                self.state = "stopped"                               # obstacle
            s = self.speed / 100
            {"forward": lambda: self.robot.forward(s), "backward": lambda: self.robot.backward(s),
             "left": lambda: self.robot.left(s), "right": lambda: self.robot.right(s),
             "stopped": self.robot.stop}[self.state]()

    def telemetry(self):
        with self.lock:
            return {"state": self.state, "speed": self.speed, "mode": self.mode, "distance": self.distance_cm()}


def poll_server(ctl):
    """Collect commands once. Commands that took too long to arrive are ignored, except stop."""
    asked = time.monotonic()
    cmds = call("GET", f"/api/devices/{DEVICE_ID}/commands/next") or []
    late = time.monotonic() - asked > COMMAND_TIMEOUT
    ctl.heard_from_server()
    for cmd in cmds if isinstance(cmds, list) else []:
        if not late or (isinstance(cmd, dict) and cmd.get("command") == "stop"):
            ctl.apply(cmd)


def network_loop(ctl, stopping):
    last_report = 0.0
    while not stopping.is_set():
        try:
            poll_server(ctl)
            if time.monotonic() - last_report > 1:
                data = {k: v for k, v in ctl.telemetry().items() if v is not None}
                call("POST", f"/api/devices/{DEVICE_ID}/telemetry",
                     {"type": "robot-car", "name": "Robot Car", "data": data})
                last_report = time.monotonic()
        except Exception as e:                                       # keep trying; the motor loop stops the robot
            print("server problem:", e)
            ctl.apply({"command": "stop"})
        stopping.wait(POLL_S)


def main():
    from robot_hw import make_distance_sensor, make_robot
    ctl = RobotController(make_robot(), make_distance_sensor())
    print(f"Robot client -> {SERVER} as '{DEVICE_ID}'. Ctrl+C to stop.")
    stopping = threading.Event()
    threading.Thread(target=network_loop, args=(ctl, stopping), daemon=True).start()
    try:
        while True:
            ctl.drive()
            time.sleep(LOOP_S)
    except KeyboardInterrupt:
        pass
    finally:
        stopping.set()
        with ctl.lock:                                               # nothing may start the motors after this
            ctl.robot.stop()


if __name__ == "__main__":
    main()
