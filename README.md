# GeoAttend — Smart QR Code & Geolocation Attendance System

A full-stack, anti-proxy smart attendance management web application built with **React**, **Vite**, **Tailwind CSS**, **Node.js / Express**, and **SQLite (`node:sqlite`)**.

Lecturers generate live attendance sessions backed by **30-second rotating QR codes** and **GPS geofencing**. Students scan the classroom QR code (or enter a session code) and check in only when physically verified inside the classroom's geofence radius.

---

## Key Features

- **Dynamic Rotating QR Codes (Anti-Proxy):** QR check-in tokens are HMAC-SHA256 signed and automatically rotate every **30 seconds** (with a 1-window grace period for GPS lock), preventing students from sharing static screenshots.
- **Server-Side Haversine Geolocation Verification:** Classroom coordinates and geofence radius (25m–500m) are validated server-side using the Haversine great-circle distance formula.
- **Interactive Classroom Maps (Leaflet):** Lecturers pin classrooms visually on OpenStreetMap or capture their live GPS; students see their live position relative to the classroom geofence circle.
- **Built-In Mobile Camera QR Scanner & Direct Link Check-In:** Students can scan with the in-app camera scanner (`html5-qrcode`), open the QR URL directly from their phone camera, or enter a 6-character manual code.
- **Role-Based Dashboards:**
  - **Lecturer:** KPI analytics, session attendance trend charts, course & room CRUD, live QR projector view with 3-second real-time attendee feed, manual attendance override, and CSV export.
  - **Student:** Personal attendance percentages by course, live active session banner, QR/GPS check-in workflow, and full attendance history.
- **Demo Mode Ready:** First startup seeds demo Lecturer & Student accounts, 3 sample courses, and historical sessions so you can test immediately.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, Tailwind CSS, React Router 7, Lucide Icons |
| QR & Maps | `qrcode.react`, `html5-qrcode`, Leaflet + OpenStreetMap |
| Backend | Node.js (v22.5+), Express 4, JWT (`jsonwebtoken`), `bcryptjs` |
| Database | Built-in SQLite (`node:sqlite`, WAL mode, zero native build tools needed) |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 22.5 or higher** (`node -v`)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Run in Development Mode
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

### 3. Production Build & Start (Single Server)
```bash
npm run build
npm start
```
The Express server automatically serves both `/api/*` and the built React app from `client/dist` on `http://localhost:5000`.

---

## Demo Accounts (Auto-Seeded)

| Role | Email | Password |
| --- | --- | --- |
| **Lecturer** | `lecturer@geoattend.edu` | `demo1234` |
| **Student** | `student@geoattend.edu` | `demo1234` |

*(You can also register new Lecturer or Student accounts anytime.)*

---

## Free Deployment on Render (HTTPS Included)

Browser **Camera QR Scanning** and **GPS Geolocation** require **HTTPS** on mobile devices. This repository includes a pre-configured `render.yaml` Blueprint for free HTTPS deployment on [Render](https://render.com):

1. Push this repository to your GitHub account.
2. Go to [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint**.
3. Connect your GitHub repository (`geoattend`) and click **Apply**.
4. Render automatically installs dependencies, builds the React app, generates a secure `JWT_SECRET`, and deploys your live HTTPS URL (e.g., `https://geoattend.onrender.com`).

> **Note on Render Free Tier Persistence:** Render's free web services use an ephemeral filesystem (data resets when the service redeploys or spins down). To keep SQLite data permanently across restarts, attach a Render Persistent Disk mounted at `/opt/render/project/src/server/data` or swap `server/src/db.js` to PostgreSQL/Turso.

---

## Project Structure

```text
geoattend/
├── client/                 # React + Vite + Tailwind frontend
│   └── src/
│       ├── api/            # Fetch client & CSV export helpers
│       ├── components/     # Layout, MapPicker, GeofenceMap, QrScanner, Toast
│       ├── context/        # AuthContext (JWT persistence)
│       └── pages/          # Auth, Lecturer & Student Dashboards, Courses, LiveSession, CheckIn, Reports
├── server/                 # Express API + node:sqlite backend
│   └── src/
│       ├── db.js           # SQLite schema & demo seeder
│       ├── routes/         # auth, courses, sessions, attendance
│       └── utils/          # Haversine geo math, rotating QR HMAC tokens, JWT middleware
├── render.yaml             # One-click Render deployment Blueprint
└── package.json            # Monorepo root scripts
```

## License

MIT
