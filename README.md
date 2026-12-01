# Pi Monitor

A Raspberry Pi system and Minecraft server remote monitoring dashboard featuring a **FastAPI + `psutil` + `mcrcon`** production backend with a zero-dependency **vanilla HTML/CSS/JS** dashboard (`/pi-monitor`), alongside an interactive **React + TypeScript + Vite** UI preview (`/src`, package `pi-monitor`) for local UI development and browser evaluation without hardware.

---

## Screenshots & Demo

### Dark Mode (Desktop)
![Pi Monitor Dark Mode](docs/screenshots/dashboard-dark.png)

### High-Contrast Light Mode (Desktop)
![Pi Monitor High-Contrast Light Mode](docs/screenshots/dashboard-light.png)

### Compact 480×320 Raspberry Pi Display
![Pi Monitor 480x320 Pi Screen](docs/screenshots/dashboard-pi-480x320.png)

- **Demo Recording:** [docs/demo.webm](docs/demo.webm) — demonstrates unlocking admin controls, restarting the Minecraft service via confirmation modal, filtering historical CPU/Temp/TPS metrics, and toggling Dark / High-Contrast Light themes.

---

## Features

- **System Telemetry (`GET /stats`)**
  - **CPU Usage**: Live utilization percentage with thin progress bar and configurable alert thresholds.
  - **RAM & Root Disk (`/`)**: Used/total GB, percentage, and threshold progress bars.
  - **CPU Temperature**: Reads `/sys/class/thermal/thermal_zone0/temp` (with `psutil.sensors_temperatures()` fallback) and displays `Normal`, `Warm`, or `Hot`.
  - **Network Throughput**: Real-time upload and download speed in `MB/s` calculated over a 1-second `psutil.net_io_counters()` diff.
  - **Clock & Uptime**: Live 1-second local clock and formatted uptime from `psutil.boot_time()`.
- **Minecraft Server Monitoring (`mcrcon`)**
  - **Online/Offline Detection**: Non-blocking TCP reachability check + RCON query with safe `{"online": false}` fallback when offline.
  - **World & Version**: Reads `level-name` from `server.properties` and version from `version_history.json`, `version.json`, or `server.properties`.
  - **Players**: Parses `list` for online/max player counts and displays individual player name pills.
  - **TPS**: Queries `forge tps`, falls back to `mspt` (converted to TPS), then Paper/Spigot `tps`.
- **Historical Metrics (`GET /history` & `GET /stats`)**
  - Background 5-second sampler maintains a rolling 120-point history buffer (`~10 minutes`) tracking **CPU %**, **CPU Temp (°C)**, and **Minecraft TPS**.
  - Interactive SVG line chart with **All / CPU / Temp / TPS** series filters and live **Peak CPU**, **Peak Temp**, and **Min TPS** summaries to diagnose lag spikes or thermal throttling.
- **Session-Authenticated Remote Actions (`POST /auth/login`, `POST /auth/logout`, `POST /action`)**
  - **No secrets in frontend JavaScript**: `ACTION_SECRET` stays exclusively on the Raspberry Pi in `/etc/pi-monitor.env`.
  - Clicking **Unlock** (or triggering **Restart server** / **Reboot Pi** while locked) prompts for the admin passcode, exchanges it server-side (`hmac.compare_digest`) for a short-lived random Bearer token (`secrets.token_urlsafe(32)`, stored SHA-256 hashed in server memory), and holds the session token strictly in browser memory (never `localStorage` or `sessionStorage`).
  - Administrative routes enforce `TRUSTED_CIDRS` client IP checks (loopback and private LAN subnets by default) and disallow wildcard CORS.
- **Theme Toggle & Custom Thresholds**
  - **Dark mode** (`#111` / `#1a1a1a`) and **High-Contrast Light mode** saved in `localStorage`.
  - **Alert Thresholds Card** lets operators customize CPU (%) and Temp (°C) warning/critical levels in `localStorage`.
  - **Responsive Layout**: Tuned for both desktop browsers and **480×320** Pi screens.

---

## Supported Hardware & Software

### Raspberry Pi Models & OS
- **Tested / Supported Boards**: Raspberry Pi 3 Model B+, Raspberry Pi 4 Model B, Raspberry Pi 5, Raspberry Pi Zero 2 W (ARM64 or ARMv7).
- **Operating System**: Raspberry Pi OS (Debian Bookworm / Bullseye) or Debian-based Linux with `systemd`, Python `3.10+`, and `/sys/class/thermal/thermal_zone0/temp`.

### Minecraft Server Software
| Server Software | Status & Players (`list`) | Version Detection | TPS Support |
| --- | --- | --- | --- |
| **Paper / Purpur / Spigot** | Yes | `version_history.json` | `mspt` / `tps` |
| **Forge / NeoForge** | Yes | `version.json` / `server.properties` | `forge tps` |
| **Fabric** | Yes | `version.json` | `mspt` (with Spark/Carpet or compatible mod) |
| **Vanilla** | Yes | `version.json` / `server.properties` | `--` (Vanilla omits RCON TPS/MSPT commands) |

---

## Repository Structure

```text
.
├── package.json                       # "pi-monitor" Vite + React + TypeScript preview config
├── index.html                         # Root Vite HTML entry point
├── src/
│   ├── App.tsx                        # Interactive React/Tailwind preview dashboard
│   ├── main.tsx                       # React entry point
│   ├── index.css                      # Tailwind CSS import
│   └── utils/
│       ├── telemetry.ts               # Pure formatting, validation, & SVG chart path helpers
│       └── telemetry.test.ts          # node:test unit tests (run via tsx --test)
├── docs/
│   ├── demo.webm                      # Dashboard walkthrough recording
│   └── screenshots/
│       ├── dashboard-dark.png         # Desktop dark mode capture
│       ├── dashboard-light.png        # Desktop high-contrast light mode capture
│       └── dashboard-pi-480x320.png   # 480x320 Pi display capture
└── pi-monitor/                        # Production Raspberry Pi FastAPI + Vanilla UI package
    ├── README.md                      # Pi-specific quick reference
    ├── backend/
    │   ├── main.py                    # FastAPI app (/stats, /history, /auth/*, /action)
    │   ├── mc_rcon.py                 # MCRcon client & server.properties/TPS parsers
    │   ├── requirements.txt           # Python dependencies
    │   └── pi-monitor.service         # systemd service unit
    ├── frontend/
    │   ├── index.html                 # Zero-dependency dashboard HTML + dialogs
    │   ├── style.css                  # Dark/light CSS variables + 480x320 media rules
    │   └── app.js                     # Polling, in-memory Bearer auth, SVG chart, thresholds
    └── tests/
        └── test_backend.py            # Python unittest suite (metrics, RCON failures, auth, actions)
```

---

## Option A: Run the Raspberry Pi Production App (`pi-monitor/`)

### 1. Install Backend Dependencies

Copy `pi-monitor/` onto your Raspberry Pi (for example `~/pi-monitor`), create a virtual environment, and install Python packages:

```bash
cd ~/pi-monitor
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

### 2. Enable RCON in Minecraft `server.properties`

```bash
nano /opt/minecraft/server.properties
```

```properties
enable-rcon=true
rcon.port=25575
rcon.password=your_strong_rcon_password
```

Restart your Minecraft server so RCON settings apply:

```bash
sudo systemctl restart minecraft
```

### 3. Configure `/etc/pi-monitor.env`

All secrets live exclusively in `/etc/pi-monitor.env` (never in frontend files):

```bash
sudo tee /etc/pi-monitor.env > /dev/null <<'EOF'
RCON_HOST=localhost
RCON_PORT=25575
RCON_PASSWORD=your_strong_rcon_password
ACTION_SECRET=replace-with-strong-admin-passcode
MC_SERVER_DIR=/opt/minecraft
MC_SERVICE_NAME=minecraft
TRUSTED_CIDRS=127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10
SESSION_TTL_SECONDS=3600
EOF

sudo chmod 600 /etc/pi-monitor.env
```

#### Grant Passwordless `sudo` for Server Restart & Reboot

Allow the service user to run only `systemctl restart <service>` and `systemctl reboot`:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart minecraft, /bin/systemctl reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor
```

### 4. Enable and Start the `systemd` Service

```bash
cd ~/pi-monitor
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor
sudo systemctl status pi-monitor
```

### 5. Allow Port `8000` (if UFW is enabled) & Open Dashboard

```bash
sudo ufw allow 8000/tcp
hostname -I
```

Open `http://<pi-ip>:8000` from a trusted device on your local network. Click **Unlock** and enter the `ACTION_SECRET` from `/etc/pi-monitor.env` whenever you want to run **Restart server** or **Reboot Pi**.

---

## Option B: Run the Local React + Vite Preview (`/src`)

To preview the dashboard UI locally without a Raspberry Pi or Minecraft server:

```bash
npm install
npm run dev
```

The Vite preview server listens on `http://localhost:3000`. Production bundle check:

```bash
npm run lint
npm run build
```

---

## Running Automated Tests

### Backend Tests (Python `unittest`)
Tests `mc_rcon.py` parsers & RCON failure handling, `psutil` snapshot collection, rolling history accumulation, `TRUSTED_CIDRS` enforcement, and Bearer session login/logout/action execution:

```bash
python3 -m py_compile pi-monitor/backend/main.py pi-monitor/backend/mc_rcon.py
python3 -m unittest discover -s pi-monitor/tests -v
```

### Frontend Logic Tests (`node:test` via `tsx`)
Tests uptime formatting, alert threshold validation, SVG chart path construction (including offline `null` gaps), and history summarization:

```bash
npx --yes tsx --test src/utils/telemetry.test.ts
```

---

## Environment & API Reference

| Variable | Default | Description |
| --- | --- | --- |
| `RCON_HOST` | `localhost` | Minecraft RCON host |
| `RCON_PORT` | `25575` | Minecraft RCON port |
| `RCON_PASSWORD` | `""` | RCON password from `server.properties` |
| `ACTION_SECRET` | `""` | Server-side passcode exchanged at `POST /auth/login` |
| `MC_SERVER_DIR` | `""` | Path to Minecraft server folder |
| `MC_SERVICE_NAME` | `minecraft` | `systemd` service name restarted by `restart_server` |
| `TRUSTED_CIDRS` | Loopback + RFC1918/ULA/Link-local | Comma-separated client IP/CIDR allowlist for `/auth/login` & `/action` |
| `SESSION_TTL_SECONDS` | `3600` | Lifetime of issued Bearer session tokens (minimum `60`s) |
| `ALLOWED_ORIGINS` | `""` | Optional comma-separated explicit CORS origins (wildcards ignored) |

### Endpoints
- `GET /stats` — Latest system telemetry, Minecraft server status, and rolling `history` array.
- `GET /history` — Rolling array of `{timestamp, cpu_percent, cpu_temp_c, tps}` samples.
- `POST /auth/login` — Body `{"secret": "..."}` (trusted IPs only); returns `{"token": "...", "expires_in": 3600}`.
- `POST /auth/logout` — Revokes the active `Authorization: Bearer <token>` session.
- `POST /action` — Requires `Authorization: Bearer <token>` and trusted client IP; executes `{"action": "restart_server"}` or `{"action": "reboot"}`.
