"""Tests the robot client's command handling with fake hardware:  python3 clients/test/test_pi_robot_client.py"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from pi_robot_client import RobotController

class FakeRobot:
    def __init__(self): self.last = None
    def forward(self, s): self.last = ("forward", s)
    def backward(self, s): self.last = ("backward", s)
    def left(self, s): self.last = ("left", s)
    def right(self, s): self.last = ("right", s)
    def stop(self): self.last = ("stop",)

class FakeSensor:
    distance = 1.0

t = [0.0]
r, s = FakeRobot(), FakeSensor()
c = RobotController(r, s, clock=lambda: t[0])
c.apply({"command": "speed", "args": {"value": 80}}); c.apply({"command": "forward"}); c.drive()
assert r.last == ("forward", 0.8), r.last
t[0] = 0.5; c.drive(); assert r.last[0] == "forward"
t[0] = 1.6; c.drive(); assert r.last == ("stop",), "should stop when commands stop arriving"
c.apply({"command": "forward"}); s.distance = 0.10; c.drive(); assert r.last == ("stop",), "obstacle stop"
s.distance = 1.0; c.apply({"command": "left"}); c.drive(); assert r.last == ("left", 0.8)
c.apply({"command": "speed", "args": {"value": 500}}); assert c.speed == 100
c.apply({"command": "mode", "args": {"value": "follow"}}); assert c.telemetry()["mode"] == "follow"
c.apply({"command": "mode", "args": {"value": "fly"}}); assert c.mode == "follow"
print("pi robot client tests: ALL PASSED")
