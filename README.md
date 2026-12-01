# IoT Dashboard – Node.js + React Native

A phone app and a Node.js server for monitoring and controlling our hardware projects:

- **Solar tracker** ([dual-axis-solar-tracker](https://github.com/hussainzia/dual-axis-solar-tracker)): live panel voltage, servo angles, the four light sensors and a voltage chart
- **Robot car** ([arduino-robot-car-projects](https://github.com/hussainzia/arduino-robot-car-projects)): drive it from the phone with hold-to-move buttons, set speed and mode, and see battery and obstacle distance

A built-in simulator creates both devices, so everything can be tried without hardware.

```mermaid
flowchart LR
    T[Solar tracker<br/>Arduino Nano] -- USB serial --> B[serial-bridge.js]
    B -- HTTP POST telemetry --> S[(Node.js server<br/>Express + WebSocket)]
    R[Robot car<br/>Raspberry Pi] -- telemetry / poll commands --> S
    M[simulator.js] -. demo devices .-> S
    S -- WebSocket live updates --> A[React Native app<br/>Expo]
    A -- HTTP commands --> S
```

## Features

| App screen | What it shows / does |
|------------|----------------------|
| **Devices** | Every device with online status, last-seen time and its key reading |
| **Solar** | Panel voltage (big number + live chart), pan/tilt angles, the 4 LDRs as a brightness grid with the up/down and left/right balance, Track / Park buttons |
| **Robot** | State, obstacle distance, battery, speed; hold-to-drive D-pad with a STOP button; speed ±10; manual / follow / avoid mode; distance chart |
| **Settings** | Server address and optional API key (saved on the phone), connection test, setup help |

The **server** keeps the last 500 readings per device and pushes every new reading to the app over a WebSocket, which reconnects by itself. It queues commands for devices (a newer movement command replaces an older one), validates commands per device type, marks a device offline after 10 s of silence, and can be protected with an API key.

## Quick start

**1. Server** (Node.js 18+; Node 22 recommended):

```bash
cd server
npm install
npm start                 # prints the address to use, e.g. http://192.168.1.20:4000
npm run simulate          # in a second terminal: demo solar tracker + robot car
```

**2. App:**

```bash
cd app
npm install
npx expo start            # scan the QR code with Expo Go (SDK 58) on your phone
npx expo start --web      # or run it in a browser
```

In the app, open **Settings**, type the server address (for example `192.168.1.20`; port 4000 is added for you) and tap **Save**. The phone and the computer must be on the same Wi-Fi network.

## Connecting real hardware

**Solar tracker (Arduino over USB).** The bridge reads the tracker's Serial Monitor lines and forwards them to the server. It also sends the app's **Track sun** / **Park** buttons back to the Arduino as `auto` / `park` (supported by the tracker firmware):

```bash
cd server
npm run bridge -- /dev/ttyUSB0      # Windows: npm run bridge -- COM5
```

**Robot car (Raspberry Pi).** Copy `clients/pi_robot_client.py` next to `robot_hw.py` from the robot repo, then run:

```bash
SERVER=http://192.168.1.20:4000 python3 pi_robot_client.py
```

It drives the motors from the app's commands and reports state and ultrasonic distance. For safety, it stops if no movement command arrives for 1 s and refuses to drive forward when something is closer than 15 cm.

**Any other device (ESP32, Arduino with Wi-Fi, Python script):** send readings with one HTTP request:

```bash
curl -X POST http://SERVER:4000/api/devices/greenhouse/telemetry \
     -H "Content-Type: application/json" \
     -d '{"type":"generic","name":"Greenhouse","data":{"temperature":24.5,"humidity":61}}'
```

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Server status |
| GET | `/api/devices` | All devices with online status and latest reading |
| GET | `/api/devices/:id/telemetry?limit=100` | Reading history (up to 500) |
| POST | `/api/devices/:id/telemetry` | Device sends `{ type, name, data: { … } }` |
| POST | `/api/devices/:id/commands` | App sends `{ command, args }` |
| GET | `/api/devices/:id/commands/next` | Device collects its pending commands |
| WS | `/ws` | Live messages: `snapshot`, `telemetry`, `device`, `devices`, `command` |

Device types and their commands: `robot-car` (forward, backward, left, right, stop, speed, mode), `solar-tracker` (auto, park) and `generic` (any command). Set `API_KEY=…` when starting the server to require an `X-API-Key` header (the app has a field for it). Keep this server on your local network; it is not meant to be exposed to the internet.

## Tests

| Command | Covers |
|---------|--------|
| `cd server && npm test` | REST API, validation, command queue, WebSocket push, API key, history limit, offline detection, serial-line parser, simulators (9 tests) |
| `cd app && npm test` | URL handling, live-update merging, chart scaling, helpers (4 tests) |
| `python3 clients/test/test_pi_robot_client.py` | Robot client: commands, speed limits, timeout stop, obstacle stop |

The app was also bundled for Android and web with `npx expo export`. The web build was then run against the live server and simulator: it showed both devices, the solar data and chart, sent a robot speed command and received the result. It has not been run on a physical phone yet.

## Folder layout

```
server/                Node.js backend (Express + ws)
  src/app.js           REST API + WebSocket
  src/store.js         devices, history, command queues
  src/simulator.js     demo solar tracker + robot car
  src/serial-bridge.js Arduino USB -> server
  src/parse.js         parses the solar tracker's serial output
  test/                node:test tests
app/                   React Native app (Expo SDK 58)
  App.js               tabs + settings
  src/screens/         Devices, Solar, Robot, Settings
  src/useDashboard.js  REST + auto-reconnecting WebSocket
  src/logic.js         pure data logic (unit-tested)
clients/               device clients (Raspberry Pi robot)
```

## Team

| Member | Responsibility |
|--------|----------------|
| Hussain Zia | Project lead, design, documentation, technical coordination, soldering |

## Acknowledgements

- The app was created from Expo's blank template (MIT); the default app icons in `app/assets` come from it. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- The code and documentation were developed with the help of Claude, an AI assistant by Anthropic. Commits are marked as co-authored.

## License

[MIT](LICENSE)
