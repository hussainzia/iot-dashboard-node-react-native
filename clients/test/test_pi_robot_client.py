"""Tests the robot client's command handling with fake hardware:  python3 clients/test/test_pi_robot_client.py"""
import os, sys, threading, time, types
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import pi_robot_client as client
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

# bad input from the network is ignored
for bad in (None, "forward", {}, {"command": "speed", "args": {"value": "fast"}}, {"command": "speed", "args": 5}, {"command": "mode", "args": None}):
    c.apply(bad)
assert c.speed == 100

# follow: drives towards something 15-40 cm ahead, waits otherwise
def fresh(distance):
    t[0] += 10; s.distance = distance
    return RobotController(r, s, clock=lambda: t[0])
c = fresh(0.30); c.apply({"command": "mode", "args": {"value": "follow"}}); c.drive(); assert r.last[0] == "forward"
s.distance = 1.0; c.drive(); assert r.last == ("stop",), "nobody to follow"
s.distance = 0.10; c.drive(); assert r.last == ("stop",), "too close"

# avoid: forward, then back up, turn, and go on
c = fresh(1.0); c.apply({"command": "mode", "args": {"value": "avoid"}}); c.drive(); assert r.last[0] == "forward"
s.distance = 0.20; c.drive(); assert r.last[0] == "backward"
t[0] += 0.35; c.drive(); assert r.last[0] == "right"
t[0] += 0.40; s.distance = 1.0; c.drive(); c.drive(); assert r.last[0] == "forward"

# STOP and the direction buttons take over from follow and avoid
c.apply({"command": "stop"}); c.drive(); assert r.last == ("stop",) and c.mode == "manual"
c.apply({"command": "mode", "args": {"value": "avoid"}}); c.apply({"command": "left"}); c.drive(); assert r.last[0] == "left" and c.mode == "manual"

# follow and avoid stop when the server goes quiet, because STOP could not get through
c = fresh(1.0); c.apply({"command": "mode", "args": {"value": "avoid"}}); c.drive(); assert r.last[0] == "forward"
t[0] += 0.9; c.heard_from_server(); t[0] += 0.9; c.drive(); assert r.last[0] == "forward"
t[0] += 0.2; c.drive(); assert r.last == ("stop",) and c.mode == "manual"

# without a distance sensor, follow and avoid are refused
c = RobotController(r, None, clock=lambda: t[0]); c.apply({"command": "mode", "args": {"value": "avoid"}}); assert c.mode == "manual"

# a command that was stuck on the network for too long is ignored, but stop always works
def slow_reply(cmds, delay):
    def call(*a, **k): time.sleep(delay); return cmds
    return call
real_call = client.call
c = RobotController(r, s); client.call = slow_reply([{"command": "forward"}], 1.1); client.poll_server(c); assert c.state == "stopped"
c.apply({"command": "forward"}); client.call = slow_reply([{"command": "stop"}], 1.1); client.poll_server(c); assert c.state == "stopped"
client.call = real_call

# whole program against a server that freezes: the robot must still stop in about 1 s
frozen, log = threading.Event(), []
class Server(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def reply(self, body):
        if frozen.is_set(): time.sleep(20)
        self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self): self.reply(b'[{"command":"forward"}]')
    def do_POST(self): self.rfile.read(int(self.headers["Content-Length"])); self.reply(b"{}")
class LoggedRobot:
    def __getattr__(self, name): return lambda *a: log.append((time.monotonic(), name))
srv = ThreadingHTTPServer(("127.0.0.1", 0), Server); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
sys.modules["robot_hw"] = types.SimpleNamespace(make_robot=LoggedRobot, make_distance_sensor=lambda: None)
client.SERVER = f"http://127.0.0.1:{srv.server_port}"
threading.Thread(target=client.main, daemon=True).start()
time.sleep(1); assert log[-1][1] == "forward"
t0 = time.monotonic(); frozen.set(); time.sleep(3)
stopped = next(when for when, name in log if when > t0 and name == "stop") - t0
assert stopped < 1.3, f"stopped after {stopped:.1f} s"
assert all(name == "stop" for when, name in log if when > t0 + stopped), "must stay stopped"
print(f"frozen server: robot stopped after {stopped:.1f} s")
print("pi robot client tests: ALL PASSED")
