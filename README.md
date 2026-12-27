<div align="center">

<img src="./client/public/icon.svg" alt="Krikbuzz Live" width="76" height="76" />

# Krikbuzz Live

**India watches cricket on its phone. Krikbuzz Live brings the stadium roar to every screen — ball by ball, in under a second, with AI that never makes up a stat.**

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-krikbuzz--live--idml.onrender.com-00875A?style=for-the-badge)](https://krikbuzz-live-idml.onrender.com/)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18_PWA-0E1A16?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![WebSockets](https://img.shields.io/badge/Realtime-WebSockets-D93025?style=for-the-badge)](https://krikbuzz-live-idml.onrender.com/api/health)

**[Open Live Match Centre →](https://krikbuzz-live-idml.onrender.com/)** · **[API Health Check](https://krikbuzz-live-idml.onrender.com/api/health)**

</div>

---

## Why It Hits Different

Drop onto a train tunnel, switch tabs, refresh mid-over — **you still won't miss a single delivery.** Every ball is sequenced, stored, fanned out over WebSockets in real time, and backed by an AI analyst that reads straight from the scorecard instead of guessing.

- **Always-Live Cricket:** A nonstop demo match (`MUT` vs `BLR`) drops a fresh delivery every **2.5 seconds** — looping seamlessly into a new edition while sequence numbers keep climbing forever.
- **Zero-Miss Reconnects:** Lost signal? The client reconnects with its last `seq`, the server replays every missed ball in exact order, and seamlessly resumes the live stream.
- **Match-Day Energy:** Predict the next over, climb the live leaderboard, banter in AI-moderated chat, grill the match with your voice, and get instant wicket alerts right on your phone.

---

## What's Built

### Live Match Experience
- **Real-Time Scoreboard** — Runs, wickets, overs (**legal balls only** — wides and no-balls never inflate the over), CRR, target, RRR, extras, and a live last-6-balls strip.
- **Always-Live Simulator & Admin Controls** — Continuous 2.5s delivery loop for match `demo`, plus admin-only buttons to bowl a **Dot**, **4**, **6**, **Wide**, or **Wicket** on demand.
- **Full Scorecard** — Live batting and bowling tables with strike rates, economies, and fall of wickets.
- **Ball-by-Ball Feed** — Animated delivery stream with color-coded `4`, `6`, `W`, `Wd`, and `Nb` badges and live commentary updates.

### Realtime Engine & Scale
- **WebSocket Fan-Out (`/ws`)** — Native WebSockets broadcast every delivery immediately to all fans watching the match.
- **Ordered Replay & Dedupe** — Reconnecting clients send `?since=<lastSeq>`; the hub buffers live events during DB replay, sends every missed ball in ascending `seq` order, then flushes buffered events without duplicates.
- **Redis Pub/Sub Adapter** — Scales WebSocket fan-out cleanly across multiple Node instances when `REDIS_URL` is configured (includes `docker-compose.yml` + `nginx.conf` for a 2-instance setup).

### Crowd Games & Fan Chat
- **Over Predictions & Live Leaderboard** — Predict `0-5`, `6-10`, or `11+` runs before an over starts. Locked server-side on the first ball, one pick per fan per over (`409` on duplicate/locked), auto-scored (`10` exact, `3` adjacent, `0` far), with leaderboard updates pushed live.
- **Realtime Fan Chat** — Live match chat protected by a **5 messages / 10 seconds** sliding-window rate limiter (`HTTP 429`) and rule + AI abuse moderation (`HTTP 422`).

### Grounded AI
- **Non-Blocking Ball Commentary** — Generates one punchy commentary line per delivery from that ball's data only — asynchronously, so it never delays the score update.
- **Ask the Match** — Answers questions like *"Who is the top scorer?"* or *"What is the run rate?"* strictly from a computed DB fact sheet, verifies LLM numbers against stored stats, and refuses out-of-scope questions instead of hallucinating.
- **Voice Input** — Speak directly into **Ask the Match** using the Web Speech API (`en-IN`).
- **AI Innings Summary** — Automatically creates an innings recap with **3 grounded highlights** when an innings wraps up and broadcasts it live.

### Auth, Mobile & Offline
- **Auth & Roles** — `scrypt` password hashing and HS256 JWT Bearer auth with server-enforced `fan` and `admin` roles (public signup always creates `fan`).
- **Mobile-First Responsive PWA** — Tabbed layout on mobile, 2-column broadcast layout on desktop, `icon.svg` branding, `manifest.webmanifest`, Service Worker shell caching, and offline scorecard fallback.
- **Wicket Alerts** — Opt-in notifications using `ServiceWorkerRegistration.showNotification()` (Android Chrome & installed iPhone 16.4+ PWA) with desktop `Notification` fallback and tap-to-focus.
- **Accessibility** — Semantic HTML, skip link, keyboard focus rings, `aria-live` score announcements, and clear loading, empty, and error states.

### Engineering & Testing
- **Multi-Database Adapter** — Runs natively on **Microsoft SQL Server (`mssql`)** locally in VS Code/SSMS, **PostgreSQL (`pg`)** on Render, and built-in `node:sqlite` for fast isolated tests.
- **Automated Test Suite** — Unit tests, full API + WebSocket contract tests, and a 50-client realtime fan-out latency benchmark (`npm run test:load`).

---
## How It Works

```text
  ┌──────────────────────────┐
  │    React + Vite PWA      │
  │    (Phone & Desktop)     │
  └───────┬──────────▲───────┘
          │          │
   REST + │          │ WebSocket
   Bearer │          │ /ws?matchId=demo&since=seq
     JWT  │          │ (ordered replay + live buffer)
          ▼          │
  ┌───────┴──────────┴───────┐        ┌──────────────────────────┐
  │   Node.js + Express API  │◄───────│     Live Simulator       │
  │      & WebSocket Hub     │        │     (1 ball / 2.5s)      │
  └───────┬──────────┬───────┘        └────────────┬─────────────┘
          │          │                             │
          │          │ instant ball, chat          │ async (non-blocking)
          │          │ & leaderboard events        │
          ▼          ▼                             ▼
  ┌──────────────┐  ┌──────────────────┐  ┌──────────────────────┐
  │  Repository  │  │  Pub/Sub Bus     │  │    Grounded AI       │
  │   Adapter    │  │  (Memory /       │  │  Gemini · Groq ·     │
  └──────┬───────┘  │   Redis)         │  │  OpenRouter + DB     │
         ▼          └──────────────────┘  │  Fallback            │
  ┌──────────────────────────────┐        └──────────────────────┘
  │ SQL Server · Postgres · SQLite│
  └──────────────────────────────┘
```

---

## API & WebSocket Contract

| Protocol / Method | Route | Auth | Response / Behavior |
|---|---|---|---|
| `GET` | `/api/health` | Public | `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (role forced to `fan`) |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `200 { token, user }` |
| `GET` | `/api/auth/me` | Bearer | Current authenticated user |
| `GET` | `/api/matches` | Public | Matches with live snapshots (`demo` first) |
| `GET` | `/api/matches/:id` | Optional | Match metadata, snapshot, balls, summaries, chat, leaderboard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq`, in order |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams `ball`, `commentary`, `chat`, `leaderboard`, `innings_summary` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) · `409` if locked or duplicate |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live ranked leaderboard |
| `GET` | `/api/matches/:id/chat` | Public | Recent match chat messages |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }` → `201` · `429` rate limit · `422` moderation block |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST` | `/api/matches/:id/simulate` | Admin | Bowls next ball (optional `{ runs, extraType, isWicket }`) · `401`/`403` otherwise |

---

## Run Locally (VS Code + SQL Server)

```bash
# 1. Install dependencies
npm install
npm --prefix client install
```

2. Run `database/sqlserver-schema.sql` in **SSMS** or the **VS Code SQL Server (`mssql`) extension** to create `krikbuzz_live`.
3. Copy `.env.example` → `.env` and add your SQL Server password, `JWT_SECRET`, and `ADMIN_PASSWORD` (LLM key is optional).
4. Start both servers in separate terminals:

```bash
# Terminal 1 — API, WebSocket & live simulator (http://localhost:4000)
npm run dev

# Terminal 2 — React PWA client (http://localhost:5173)
npm run dev:client
```

### Multi-Instance Redis Demo
```bash
docker compose up --build
# Load-balanced behind Nginx at http://localhost:8080
```

---

## Tests

```bash
# Unit + full API & WebSocket contract tests (runs on in-memory SQLite)
npm test

# 50-client realtime WebSocket fan-out test (local)
BASE_URL=http://localhost:4000 ADMIN_PASSWORD=<your-admin-pass> npm run test:load

# 50-client realtime WebSocket fan-out test (live Render URL)
BASE_URL=https://krikbuzz-live-idml.onrender.com ADMIN_PASSWORD=<your-admin-pass> npm run test:load
```

---

## Deployed on Render

Runs as a single unified Node service serving the API, WebSocket hub, and built React PWA (`client/dist`), backed by Render PostgreSQL via `render.yaml`:

- **Live URL:** [https://krikbuzz-live-idml.onrender.com/](https://krikbuzz-live-idml.onrender.com/)
- **Build Command:** `npm install && npm --prefix client install && npm --prefix client run build`
- **Start Command:** `npm start`
- **Health Check:** `/api/health`

*(Render's free tier sleeps after inactivity — open the link once to wake it up before live testing.)*

---

## Under the Hood: Key Design Answers

1. **How does a reconnecting fan catch up without missing a ball?**
   The client tracks its highest seen `seq` and reconnects to `/ws?matchId=demo&since=<lastSeq>`. The hub sets `replaying = true`, buffers incoming live events while reading `seq > since ORDER BY seq ASC` from the DB, emits every missed ball first, flushes buffered events sorted by `seq` while dropping anything `<= lastSentSeq`, and then switches to direct live fan-out.

2. **How do we stop the AI from inventing stats?**
   Every `POST /api/matches/:id/ask` call builds a fresh JSON fact sheet directly from the stored `balls` table first. Out-of-scope questions are refused immediately. When an LLM is configured, it can only cite numbers inside that JSON — a post-check rejects any fabricated number and falls back to a deterministic formatter built directly from DB aggregates.

3. **What breaks first at 100,000 fans?**
   Single-process WebSocket memory/CPU fan-out and reconnect bursts hammering the database simultaneously. The fix: scale WS nodes behind Redis Pub/Sub (`server/src/ws/pubsub.js`), isolate the ball simulator to one worker, serve the recent replay tail from Redis instead of querying Postgres/SQL Server per reconnect, pre-serialize each broadcast frame once, and cache `/api/matches` behind a CDN.

---

<div align="center">

Built for speed, accuracy, and match-day chaos. **Enjoy the game.**

</div>
