# Pi Monitor

A web dashboard to watch your **Raspberry Pi** and **Minecraft server** from any phone, tablet, laptop, or small Pi screen (`480×320`).

> **Which folder do I use? (Read this first)**
> - **Running on a real Raspberry Pi?** Use the **`pi-monitor/`** folder ([jump to Part 1](#part-1-install-on-your-raspberry-pi-pi-monitor)). It runs a lightweight Python server (`FastAPI`) and opens a fast, dependency-free dashboard in your browser.
> - **Just testing the UI on your PC/Mac without a Raspberry Pi?** Use the root folder (**`src/`**) ([jump to Part 2](#part-2-preview-the-ui-on-your-computer-src)). It runs a local React preview with simulated live data so you can see how the dashboard looks and works.

---

## Screenshots & Demo

### Dark Mode (Desktop)
![Pi Monitor Dark Mode](docs/screenshots/dashboard-dark.png)

### High-Contrast Light Mode (Desktop)
![Pi Monitor High-Contrast Light Mode](docs/screenshots/dashboard-light.png)

### Compact 480×320 Raspberry Pi Display
![Pi Monitor 480x320 Pi Screen](docs/screenshots/dashboard-pi-480x320.png)

- **Demo Video:** [docs/demo.webm](docs/demo.webm) — shows unlocking admin controls, restarting the Minecraft server safely, filtering the history graph, and switching between Dark and High-Contrast Light mode.

---

## What It Shows & Does

- **System Stats (`GET /stats`)**:
  - **CPU %**: How hard your Raspberry Pi processor is working, with color alerts (green → amber → red).
  - **RAM & Disk (`/`)**: Memory and SD card / SSD space used vs. total.
  - **CPU Temperature**: Reads the Pi temperature sensor (`/sys/class/thermal/thermal_zone0/temp`) and labels it `Normal`, `Warm`, or `Hot`.
  - **Battery Health & Power**: Shows UPS/battery charge %, status (`Charging`, `Discharging`, `Full`, `AC Power`, or `No UPS detected`), battery health, voltage, estimated runtime left, and Raspberry Pi undervoltage warnings (`vcgencmd get_throttled`). Works with Linux `/sys/class/power_supply/*` UPS HATs, Network UPS Tools (`upsc`), or `psutil`, and falls back safely if your Pi is plugged straight into the wall.
  - **Network Speed**: Live Upload & Download speed in `MB/s`.
  - **Clock & Uptime**: Live clock plus how long the Pi has been turned on.
- **Minecraft Server (`mcrcon`)**:
  - **Online / Offline dot**: Automatically checks if Minecraft is reachable.
  - **World Name & Version**: Reads your `server.properties` and `version_history.json` / `version.json`.
  - **Players Online**: Shows how many players are connected and lists every player's username.
  - **TPS (Ticks Per Second)**: Shows server smoothness (`20.0` is ideal; supports Paper/Purpur/Spigot, Forge/NeoForge, and Fabric with MSPT).
  - **Loopback Ping Test (`GET /minecraft/ping`)**: Click **Test** next to **Ping** to measure internal response time (`ms`) between the Pi and the Minecraft port.
- **Metrics History Chart (`GET /history`)**:
  - Saves the last 120 readings (~10 minutes) of **CPU %**, **Temp (°C)**, and **TPS** so you can spot when lag or overheating happened. Use the **All / CPU / Temp / TPS** buttons to focus on one line.
- **Safe Remote Actions (`POST /auth/login`, `POST /action`, `POST /minecraft/*`)**:
  - Lets you click **Restart server** or **Reboot Pi** from the browser with a confirmation popup.
  - **Minecraft Server Controls** (all require admin unlock):
    - **Send Command** — run any RCON command (e.g. `/time set day`, `/stop`)
    - **Say** — broadcast a message to all players
    - **Op / Deop** — grant or remove operator status on a player
    - **Whitelist Add / Remove / List** — manage the server whitelist
    - **Kick / Ban / Pardon** — kick or ban a player (with optional reason), or pardon a banned player
    - **Save-all** — flush all world chunks to disk
    - **Stop server** — shut down the Minecraft server (players are disconnected)
  - **Locked by default**: Your admin passcode (`ACTION_SECRET`) stays hidden on the Raspberry Pi in `/etc/pi-monitor.env`—never in browser JavaScript. Only devices on your local home network (`TRUSTED_CIDRS`) can unlock and run actions.
- **Chat & Info Tab**: Server info panel (address, version, world, gamemode, difficulty, players, TPS, uptime) plus a live in-game chat feed with color-coded messages (chat / system / join / leave), timestamps, and a send box (admin unlock required).
- **Custom Alert Thresholds & Theme Toggle**:
  - Switch between **Dark mode** and **High-Contrast Light mode** (saved in your browser).
  - Customize CPU (%) and Temperature (°C) warning/critical alert levels in the **Alert Thresholds** card.
- **Critical Events Log & CSV Export (`GET /events`)**:
  - Scrollable log at the bottom showing important events (high CPU, overheating, low TPS, low UPS battery, undervoltage, server restarts, connection loss).
  - Click **Export CSV** to download the log as a spreadsheet-friendly `.csv` file, or **Clear** to reset the view.

---

## What You Need Before Starting

- **Raspberry Pi**: Pi 3 B+, Pi 4, Pi 5, or Pi Zero 2 W running Raspberry Pi OS (Debian Bookworm / Bullseye) or Debian Linux.
- **Python**: Version `3.10` or newer (included on modern Raspberry Pi OS).
- **Minecraft Server** (optional—if Minecraft is offline, system stats still work):
  - **Paper / Purpur / Spigot**: Full support (players, version, TPS).
  - **Forge / NeoForge**: Full support (`forge tps`).
  - **Fabric**: Players & version work; TPS works if you have a mod providing `/mspt` (like Spark or Carpet).
  - **Vanilla**: Players & version work; TPS shows `--` because Vanilla Minecraft does not expose TPS over RCON.

---

## Project Folder Map

```text
.
├── package.json                       # Config for the local React UI preview ("pi-monitor")
├── src/                               # Local React + TypeScript preview app (no Pi needed)
│   ├── App.tsx                        # Preview dashboard UI
│   └── utils/
│       ├── telemetry.ts               # Formatting, CSV export, chart & alert helpers
│       └── telemetry.test.ts          # Unit tests for frontend helpers
├── docs/                              # Screenshots and demo video
└── pi-monitor/                        # <-- COPY THIS FOLDER TO YOUR RASPBERRY PI
    ├── README.md                      # Quick Pi-only setup guide
    ├── backend/
    │   ├── main.py                    # Python FastAPI server (collects stats & handles buttons)
    │   ├── mc_rcon.py                 # Talks to your Minecraft server over RCON
    │   ├── requirements.txt           # List of Python libraries to install
    │   └── pi-monitor.service         # Auto-start file so it runs when your Pi boots
    ├── frontend/
    │   ├── index.html                 # Dashboard web page
    │   ├── style.css                  # Dark/Light theme + 480x320 layout styles
    │   └── app.js                     # Refreshes stats every 5s & handles buttons/charts
    └── tests/
        └── test_backend.py            # Automated Python tests for the backend
```

---

## Part 1: Install on Your Raspberry Pi (`pi-monitor/`)

Follow these steps **in order** on your Raspberry Pi terminal (either directly or over SSH).

### Step 1: Copy `pi-monitor/` to your Pi and install Python libraries

Put the `pi-monitor` folder in your home directory (`~/pi-monitor`), then run these commands one block at a time:

```bash
# 1. Make sure Python's virtual environment tool is installed (fixes "ensurepip is not available" errors)
sudo apt update && sudo apt install -y python3-venv python3-pip

# 2. Go into the pi-monitor folder
cd ~/pi-monitor

# 3. Create an isolated Python folder ("venv") so packages don't clash with your OS
python3 -m venv venv

# 4. Activate that Python environment (your prompt will change to show "(venv)")
source venv/bin/activate

# 5. Install FastAPI, uvicorn, psutil, and mcrcon inside venv
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

> **Tip:** Later, when the background service runs on boot, it uses `~/pi-monitor/venv/bin/uvicorn` automatically—you will never need to run `source venv/bin/activate` again.

---

### Step 2: Turn on RCON in your Minecraft server

RCON is Minecraft's built-in remote status channel. It lets Pi Monitor ask Minecraft *"who is online?"* and *"what is the TPS?"* safely.

1. Open your Minecraft `server.properties` file (replace `/opt/minecraft` with wherever your Minecraft server folder actually lives, e.g. `~/minecraft`):

```bash
nano /opt/minecraft/server.properties
```

2. Find (or add at the bottom) these three lines and set a strong password:

```properties
enable-rcon=true
rcon.port=25575
rcon.password=PUT_YOUR_RCON_PASSWORD_HERE
```

3. Save and close `nano`: press **`Ctrl + O`**, press **`Enter`**, then press **`Ctrl + X`**.

4. Restart your Minecraft server so the new RCON settings take effect (if your service has a different name like `papermc`, replace `minecraft` with your service name):

```bash
sudo systemctl restart minecraft
```

> **Not sure what your Minecraft service is called?** Run:
> `systemctl list-units --type=service | grep -iE 'mine|paper|mc'`

---

### Step 3: Create the secret settings file (`/etc/pi-monitor.env`)

This file holds your passwords and paths **on the Raspberry Pi only**. Never share it or put passwords in `app.js`.

**Before pasting**, edit these values in the block below:
- `RCON_PASSWORD` → Must match `rcon.password` from Step 2.
- `ACTION_SECRET` → Pick a strong passcode you will type when clicking **Unlock** in the dashboard.
- `MC_SERVER_DIR` → Your Minecraft server folder path (e.g. `/opt/minecraft` or `/home/pi/minecraft`).
- `MC_SERVICE_NAME` → Your Minecraft `systemd` service name (usually `minecraft`).
- *(Optional)* Add `UPS_NAME=myups@localhost` at the bottom if you use Network UPS Tools (`upsc`).

```bash
sudo tee /etc/pi-monitor.env > /dev/null <<'EOF'
RCON_HOST=localhost
RCON_PORT=25575
RCON_PASSWORD=PUT_YOUR_RCON_PASSWORD_HERE
ACTION_SECRET=PUT_YOUR_DASHBOARD_ADMIN_PASSCODE_HERE
MC_SERVER_DIR=/opt/minecraft
MC_SERVICE_NAME=minecraft
TRUSTED_CIDRS=127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,fe80::/10
SESSION_TTL_SECONDS=3600
EOF

# Lock the file so only root can read your passwords
sudo chmod 600 /etc/pi-monitor.env
```

---

### Step 4: Allow Pi Monitor to run "Restart server" and "Reboot Pi"

Because restarting services and rebooting normally require `sudo` (admin) password prompts, we give your user permission to run **only** those two exact commands without typing a Linux password in the terminal.

*(If your Minecraft service is NOT named `minecraft`, change `minecraft` in the command below to match `MC_SERVICE_NAME`.)*

```bash
SYSTEMCTL_BIN=$(command -v systemctl)
echo "$USER ALL=(ALL) NOPASSWD: $SYSTEMCTL_BIN restart minecraft, $SYSTEMCTL_BIN reboot" | sudo tee /etc/sudoers.d/pi-monitor > /dev/null
sudo chmod 440 /etc/sudoers.d/pi-monitor

# Verify there are zero syntax errors (must print "parsed OK")
sudo visudo -cf /etc/sudoers.d/pi-monitor
```

---

### Step 5: Set up auto-start on boot (`systemd`)

This registers Pi Monitor as a background service that starts automatically every time your Raspberry Pi turns on.

```bash
cd ~/pi-monitor

# Update the template service file with your current username and folder path, then install it
sed -e "s|User=pi|User=$USER|" -e "s|/home/pi/pi-monitor|$PWD|g" backend/pi-monitor.service | sudo tee /etc/systemd/system/pi-monitor.service > /dev/null

# Tell Linux to load the new service, enable it on boot, and start it now
sudo systemctl daemon-reload
sudo systemctl enable pi-monitor
sudo systemctl start pi-monitor

# Check that it says "active (running)" — press Q on your keyboard to exit this screen
sudo systemctl status pi-monitor
```

---

### Step 6: Open port `8000` (only if using UFW) and view your dashboard

1. Find your Raspberry Pi's local IP address:

```bash
hostname -I
```

Look at the first number printed (for example, `192.168.1.42`).

2. **Only if you turned on the `ufw` firewall** (skip if `ufw: command not found`—Raspberry Pi OS does not install UFW by default):

```bash
sudo ufw allow 8000/tcp
```

3. Open any web browser on your phone or laptop (connected to the same Wi-Fi/router) and go to:

```text
http://192.168.1.42:8000
```
*(Replace `192.168.1.42` with the IP from `hostname -I`.)*

4. To use **Restart server** or **Reboot Pi**, click **Unlock** at the top right and enter the `ACTION_SECRET` you chose in Step 3.

---

## Troubleshooting (If Something Doesn't Work)

| Problem | Quick Check & Fix |
| --- | --- |
| **Page won't load in browser** | Run `sudo systemctl status pi-monitor`. If it failed, inspect logs with `sudo journalctl -u pi-monitor -n 40 --no-pager`. |
| **Minecraft shows Offline even when running** | Make sure `enable-rcon=true` and `rcon.password` in `server.properties` match `RCON_PASSWORD` in `/etc/pi-monitor.env`, then restart both Minecraft (`sudo systemctl restart minecraft`) and Pi Monitor (`sudo systemctl restart pi-monitor`). |
| **"Restart server" says permission denied** | Re-run Step 4, making sure the service name after `restart` matches `MC_SERVICE_NAME` in `/etc/pi-monitor.env`, then run `sudo visudo -cf /etc/sudoers.d/pi-monitor`. |
| **Battery card says "No UPS detected"** | Normal if your Pi uses a regular wall adapter without a UPS HAT or USB UPS. If you use NUT (`upsc`), add `UPS_NAME=your_ups@localhost` to `/etc/pi-monitor.env` and restart `pi-monitor`. |
| **Forgot or changed `/etc/pi-monitor.env`** | Edit with `sudo nano /etc/pi-monitor.env`, save (`Ctrl+O`, `Enter`, `Ctrl+X`), then apply changes with `sudo systemctl restart pi-monitor`. |

---

## Part 2: Preview the UI on Your Computer (`src/`)

If you **do not** have a Raspberry Pi yet and just want to see or edit the dashboard UI locally (requires Node.js 18+):

```bash
# 1. Install JavaScript dependencies
npm install

# 2. Start the preview server at http://localhost:3000
npm run dev
```

To verify TypeScript types and build the production bundle:

```bash
npm run lint
npm run build
```

---

## Running Automated Tests

You can run both test suites on your computer or Raspberry Pi without needing a live Minecraft server:

### 1. Backend Python Tests (`unittest`)
Tests RCON output parsing, offline fallback, sysfs/NUT/`psutil` battery health & undervoltage alerts, rolling metrics history, `TRUSTED_CIDRS` IP blocking, Bearer login/logout, and restart/reboot endpoints:

```bash
python3 -m py_compile pi-monitor/backend/main.py pi-monitor/backend/mc_rcon.py
python3 -m unittest discover -s pi-monitor/tests -v
```

### 2. Frontend Helper Tests (`node:test` via `tsx`)
Tests uptime formatting, threshold validation, SVG chart path math, CSV export escaping, and battery/alert transitions:

```bash
npx --yes tsx --test src/utils/telemetry.test.ts
```

---

## Reference: Environment Variables & API Endpoints

### Environment Variables (`/etc/pi-monitor.env`)

| Variable | Default | What it does |
| --- | --- | --- |
| `RCON_HOST` | `localhost` | Hostname or IP of Minecraft RCON (`localhost` when on the same Pi) |
| `RCON_PORT` | `25575` | Matches `rcon.port` in `server.properties` |
| `RCON_PASSWORD` | `""` | Matches `rcon.password` in `server.properties` |
| `ACTION_SECRET` | `""` | Admin passcode typed in the **Unlock** dialog |
| `MC_SERVER_DIR` | `""` | Path to your Minecraft server folder |
| `MC_SERVICE_NAME` | `minecraft` | `systemd` service name restarted by **Restart server** |
| `TRUSTED_CIDRS` | Loopback + Private LAN | IP ranges allowed to unlock and run admin actions |
| `SESSION_TTL_SECONDS` | `3600` | How long an unlocked session lasts in seconds (minimum `60`) |
| `ALLOWED_ORIGINS` | `""` | Optional comma-separated CORS origins (wildcards `*` are ignored) |
| `UPS_NAME` | `""` | Optional NUT UPS name (e.g. `myups@localhost`) queried via `upsc` |

### API Endpoints

| Method & Path | Auth Needed? | Description |
| --- | --- | --- |
| `GET /stats` | No | Latest system metrics (CPU, RAM, Disk, Temp, Battery, Network, Uptime), Minecraft status, history, and events |
| `GET /history` | No | Rolling 120-sample array of `{timestamp, cpu_percent, cpu_temp_c, tps}` |
| `GET /events` | No | Recent critical system and Minecraft event entries |
| `GET /minecraft/ping` | No | Measures internal loopback TCP latency (`ms`) to the Minecraft server |
| `POST /auth/login` | Trusted IP + Passcode | Exchanges `{"secret": "..."}` for a short-lived Bearer token |
| `POST /auth/logout` | Optional Bearer Token | Revokes the active admin session token |
|| `POST /action` | Trusted IP + Bearer Token | Runs `{"action": "restart_server"}` or `{"action": "reboot"}` ||
|| `POST /minecraft/say` | Trusted IP + Bearer Token | Broadcasts a message to all players ||
|| `POST /minecraft/command` | Trusted IP + Bearer Token | Runs any RCON command on the server ||
|| `POST /minecraft/op` | Trusted IP + Bearer Token | Grants operator status to a player ||
|| `POST /minecraft/deop` | Trusted IP + Bearer Token | Removes operator status from a player ||
|| `POST /minecraft/whitelist` | Trusted IP + Bearer Token | Adds, removes, or lists whitelisted players ||
|| `POST /minecraft/kick` | Trusted IP + Bearer Token | Kicks a player (optional reason) ||
|| `POST /minecraft/ban` | Trusted IP + Bearer Token | Bans a player (optional reason) ||
|| `POST /minecraft/pardon` | Trusted IP + Bearer Token | Pardons (unbans) a player ||
|| `POST /minecraft/save-all` | Trusted IP + Bearer Token | Flushes all world chunks to disk ||
|| `POST /minecraft/stop` | Trusted IP + Bearer Token | Shuts down the Minecraft server ||
