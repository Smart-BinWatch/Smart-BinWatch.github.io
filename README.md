# BinWatch — Smart Dustbin Monitor

An installable web app (PWA) that shows your smart solar-powered dustbins and
their live details — fill level, battery, voltage, solar current and location —
in a graphical, animated dashboard. It reads your **Automated Dustbin System**
Firebase Realtime Database and refreshes every few seconds.

**Zero configuration.** No API keys, no build step, no secrets. Just upload the
files to GitHub and turn on Pages.

---

## Deploy to GitHub Pages (about 2 minutes)

### Step 1 — Make your database readable
The app reads `dustbins` over Firebase's public REST endpoint, so that node must
allow public reads. In the **Firebase Console → Realtime Database → Rules**, paste
this and click **Publish**:

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "dustbins": { ".read": true, ".write": false }
  }
}
```

This lets anyone *read* bin data (fine for a public dashboard) but blocks all
writes from the web. Your device/gateway keeps writing via the Admin SDK
server-side, which bypasses these rules. (This file is included as
`database.rules.json`.)

### Step 2 — Put the files on GitHub
1. Create a new repository (e.g. `binwatch`) at https://github.com/new
2. Click **uploading an existing file**, drag in **all** the files from this
   folder (keep the `icons/` folder), and **Commit**.

### Step 3 — Turn on Pages
Repo → **Settings → Pages** → under *Build and deployment* set **Source:
Deploy from a branch**, **Branch: `main`**, **Folder: `/ (root)`** → **Save**.

Wait ~1 minute. Your app is live at:
```
https://<your-username>.github.io/<repo-name>/
```

That's it. It'll show your bins and keep them updated automatically.

---

## Install it as an app
- **Android / Chrome / Edge:** open the site → tap **Install app** in the header
  (or browser menu → *Install app* / *Add to Home screen*).
- **iPhone / Safari:** Share → **Add to Home Screen**.
- **Desktop Chrome / Edge:** install icon in the address bar, or the header button.

Once installed it opens full-screen like a native app and caches its shell for
offline use.

---

## About security (short version)
- The **database URL** in the app is a public identifier — safe to ship. That's
  how every Firebase web app works.
- The **admin service-account key** and the **database secret** you had are
  full-access credentials. They are **not** used by this app and must never be
  put in a website. Since they were shared earlier, rotate them in the Firebase
  Console (Project Settings → Service Accounts / Database Secrets).
- All access control for the app comes from the rules in Step 1.

---

## Run locally (optional)
```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Data model
Reads `dustbins/<binId>` with these fields (all optional; missing values handled):

| Field | Type | Shown as |
|---|---|---|
| `fillLevel` | 0–100 | Tank gauge |
| `binFull` | bool | Full status |
| `status` | `AVAILABLE` / `FULL` | Status badge |
| `batteryPercent` | 0–100 | Battery bar |
| `batteryVoltage` | number | Voltage readout |
| `solarCurrent` | number | Solar bar |
| `latitude`, `longitude` | number | Location / Maps link |

New bins added under `dustbins/` appear automatically.

## Files
```
index.html            App shell
styles.css            Design system + animations
app.js                Fetches Firebase REST data, renders, PWA logic
sw.js                 Service worker (offline shell)
manifest.json         PWA manifest
database.rules.json   Security rules to publish (Step 1)
icons/                App icons
```

## Change the refresh rate
In `app.js`, edit `POLL_MS` (milliseconds) near the top. Default is 5000 (5s).
