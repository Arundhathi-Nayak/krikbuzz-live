# Krikbuzz Live — Architecture

This document describes the architecture, data model, realtime protocols, AI guardrails, security model, failure handling, and scaling strategy behind **Krikbuzz Live**.

**Live Deployment:** [https://krikbuzz-live-idml.onrender.com/](https://krikbuzz-live-idml.onrender.com/)

---

## 1. Goals & Constraints

| Requirement | Target | How It Is Met |
|---|---|---|
| Live delivery fan-out | `< 1 s` to all fans of a match | Simulator broadcasts ball event immediately before AI commentary runs |
| Zero-miss reconnect | Every missed ball, in order, no duplicates | Monotonic `seq` per match + server-side live buffer during DB replay |
| Correct cricket math | Accurate to every single ball | Pure scorecard engine counting **legal balls only** for overs |
| Prediction integrity | No late or double picks | Server-side over-start lock + DB `UNIQUE` constraint (`HTTP 409`) |
| Safe realtime chat | Spam & abuse blocked | Sliding-window limiter (`5 / 10 s` → `429`) + moderation (`422`) |
| Grounded AI | Zero invented numbers | DB fact sheet + out-of-scope refusal + numeric verification + fallback |
| Mobile readiness | Works on weak networks & phones | Responsive PWA, offline scorecard cache, SW wicket alerts, voice Q&A |
| Cloud portability | Local SQL Server & Render cloud | Unified multi-dialect DB adapter (`mssql`, `postgres`, `sqlite`) |

**Non-Goals:** Real-money betting, third-party live cricket data scraping, or closed-app VAPID push notifications (alerts work while the browser tab or installed PWA is active).

---

## 2. High-Level Architecture

Single unified Node.js service (serves REST API, WebSocket hub, and built React PWA on one port for simple deployment and zero CORS friction on Render), with horizontal scaling unlocked via `REDIS_URL`.

```text
                        ┌─────────────────────────┐
                        │    React 18 + Vite PWA  │
                        │  Desktop · Android · iOS│
                        │ (SW Cache · Voice · Bell)│
                        └──────┬──────────▲───────┘
                               │          │
                        REST + │          │ WebSocket
                        Bearer │          │ /ws?matchId=demo&since=seq
                          JWT  │          │
                               ▼          │
┌──────────────────────────────────────────────────────────────────────┐
│                     Node.js 22 Server (Single Port)                  │
│                                                                      │
│  ┌──────────────┐   ┌──────────────────┐   ┌──────────────────────┐  │
│  │ Express API  │   │  WebSocket Hub   │   │  Match Simulator     │  │
│  │ auth, matches│◄──┤ replay + live    │◄──┤  demo loop (2.5s)    │  │
│  │ predict, chat│   │ buffer + heartbeat│  │  admin /simulate     │  │
│  │ ask, simulate│   └────────▲─────────┘   └──────────┬───────────┘  │
│  └──────┬───────┘            │                        │              │
│         │             ┌──────┴───────┐                │              │
│         │             │ Pub/Sub Bus  │◄───────────────┘              │
│         │             │Memory / Redis│                               │
│         │             └──────────────┘                               │
│         │                                                            │
│         ├───────────────────────────────┐                            │
│         ▼                               ▼                            │
│  ┌──────────────────┐          ┌───────────────────────┐             │
│  │ Repository Layer │          │   Grounded AI Layer   │             │
│  │ + Multi-Dialect  │          │ Gemini/Groq/OpenRouter│             │
│  │    DB Adapter    │          │ + Deterministic Engine│             │
│  └────────┬─────────┘          └───────────────────────┘             │
└───────────┼──────────────────────────────────────────────────────────┘
            ▼
┌─────────────────────────────────────┐
│  SQL Server (local VS Code / SSMS)  │
│  PostgreSQL (Render production)     │
│  SQLite (isolated automated tests)  │
└─────────────────────────────────────┘
```

### Component Responsibilities

| Module | Path | Responsibility |
|---|---|---|
| Entrypoint | `server/src/index.js` | Initializes DB, seeds admin/`demo`, starts HTTP + WS + simulator, handles graceful shutdown |
| App Factory | `server/src/app.js` | Mounts middleware, `/api/*` routers, and static `client/dist` SPA fallback |
| Auth & RBAC | `server/src/auth/*` | `scrypt` password hashing, HS256 JWT sign/verify, `optionalAuth` / `requireAuth` / `requireAdmin` |
| DB Adapter | `server/src/db/*` | Unified query interface across `mssql`, `pg`, and `node:sqlite`; schema bootstrap & repository |
| Cricket Engine | `server/src/engine/*` | Pure scorecard math, bucket scoring (`10`/`3`/`0`), weighted ball simulator & edition loop |
| AI Layer | `server/src/ai/*` | Provider abstraction, async ball commentary, chat moderation, grounded Q&A, innings summary |
| Realtime Hub | `server/src/ws/*` | Upgrade routing (`/ws`), replay buffering, deduplication, 25s ping/pong heartbeat, Redis Pub/Sub |
| Rate Limiter | `server/src/middleware/rateLimit.js` | Per-user sliding window (`5` messages / `10 s` → `HTTP 429` + `Retry-After`) |
| PWA Client | `client/src/*` | `useAuth`, `useMatchSocket` (exp. backoff + `lastSeq`), `useNotifications`, offline fallback cache |

---

## 3. Core Data Flows

### 3.1 Critical Path: Delivery Broadcast vs. Async AI

AI calls are **explicitly kept off the critical path** so LLM latency or outages can never stall the live score.

```text
Simulator / Admin POST /simulate
   │
   ├─► 1. Compute legal ball count, over, batting/bowling state
   ├─► 2. Persist ball to DB with seq = last_seq + 1
   ├─► 3. Update match state (edition, innings, target, last_seq)
   ├─► 4. PUBLISH { type: "ball", seq, score, snapshot }  ◄── Fans see score immediately
   ├─► 5. If over finished / innings ended → score predictions & PUBLISH "leaderboard"
   │
   ├─► (async, non-blocking) Generate 1-line AI commentary
   │       └─► UPDATE balls.commentary ─► PUBLISH { type: "commentary", seq, commentary }
   │
   └─► (async, non-blocking, if innings ended) Generate 3-highlight summary
           └─► INSERT innings_summaries ─► PUBLISH { type: "innings_summary", ... }
```

### 3.2 Reconnect & Ordered Replay Protocol (Zero Gaps, Zero Duplicates)

A naive reconnect (query DB → subscribe to live events) loses any ball bowled **during** the DB query. Conversely, subscribing first without buffering delivers live ball `#45` before missed ball `#43`. Krikbuzz Live closes that race condition with a per-client buffer:

```text
Client (lastSeq = 40)                     WS Hub (/ws?matchId=demo&since=40)       DB
   │                                            │                                  │
   ├────── WS connect (since=40) ──────────────►│                                  │
   │                                            ├─ Add client to room              │
   │                                            │  (replaying=true, lastSentSeq=40)│
   │                                            ├── SELECT seq > 40 ORDER BY seq ─►│
   │                                            │   [live ball #43 arrives!]       │
   │                                            │   └─ pushed to client.buffer     │
   │                                            │◄── returns balls [#41, #42, #43]─┤
   │◄── send #41, #42, #43 (lastSentSeq=43) ────┤                                  │
   │                                            ├─ Sort & flush client.buffer:     │
   │                                            │  drop #43 (seq <= lastSentSeq)   │
   │                                            ├─ Set replaying = false           │
   │◄── send live #44 (direct fan-out) ─────────┤                                  │
```

**Looping Match Safety:** When the `demo` match completes both innings, `edition` increments (`1 → 2`) and `innings`/`target` reset to start a fresh match — **but `seq` never resets**. Every ball ever bowled has a globally unique, strictly increasing `(match_id, seq)`. On `match_reset`, clients clear the displayed edition's balls while preserving `lastSeqRef`.

### 3.3 Prediction Locking & Scoring Lifecycle

```text
Before Over N starts:
  Fan calls POST /api/matches/:id/predictions { innings, over: N, bucket }
    ├─ Validate bucket ∈ { "0-5", "6-10", "11+" }             → else 400
    ├─ Reject if match.innings > innings                       → else 409
    ├─ Reject if ANY ball exists for (edition, innings, N)     → else 409 (locked!)
    └─ INSERT with UNIQUE(match_id, user_id, edition, innings, over_num)
         └─ On duplicate violation                             → 409

When Over N ends (6th legal ball OR innings ends mid-over):
  actualRuns = sum(bat_runs + extras) for over N
  actualBucket = 0..5 → "0-5" | 6..10 → "6-10" | 11+ → "11+"
  diff = |index(predicted) - index(actualBucket)|
    ├─ diff === 0 → 10 points (exact)
    ├─ diff === 1 →  3 points (adjacent)
    └─ diff === 2 →  0 points
  Update rows + broadcast { type: "leaderboard", leaderboard }
```

### 3.4 Fan Chat Moderation & Rate-Limit Order

```text
POST /api/matches/:id/chat { text }
  │
  ├─ 1. requireAuth (Bearer JWT)                   → 401 if missing/invalid
  ├─ 2. Sliding-window rate limit (5 msgs / 10 s)  → 429 + Retry-After header
  ├─ 3. Input validation (non-empty, ≤ 400 chars)  → 400
  ├─ 4. Rule-based abuse/spam check                → 422 (zero LLM cost!)
  ├─ 5. Optional LLM moderation (4 s timeout)      → 422 if BLOCK
  └─ 6. INSERT chat_messages + PUBLISH "chat"      → 201
```

Checking the **rate limiter and regex rules before the LLM** protects API quota and keeps abuse blocking instantaneous.

### 3.5 Grounded "Ask the Match" Pipeline

```text
POST /api/matches/:id/ask { question }
  │
  ├─ 1. Out-of-scope pattern check (weather, bets, career, future winner...)
  │       └─ Match → Return fixed refusal immediately
  ├─ 2. Build deterministic JSON fact sheet directly from stored edition balls
  │       (score, overs, CRR, RRR, target, extras, batters, bowlers, FoW)
  ├─ 3. If NO LLM key configured → deterministic DB answer formatter
  └─ 4. If LLM key configured:
          ├─ Prompt strictly forbids citing numbers outside MATCH_DATA
          ├─ Post-check: extract every \d+(\.\d+)? from LLM output
          │   └─ Any number missing from fact sheet JSON?
          │         └─ Reject LLM reply → fall back to deterministic DB answer!
          └─ All numbers verified → return { answer, grounded: true, source }
```

---

## 4. Data Model & Indexing

All primary/indexed IDs use fixed-width strings (`NVARCHAR(64)` in SQL Server, `TEXT` in Postgres/SQLite) because SQL Server forbids indexing `TEXT`/`NVARCHAR(MAX)` columns.

| Table | Primary Key | Unique Constraints | Indexes | Notes |
|---|---|---|---|---|
| `users` | `id` | `UNIQUE(email)` | PK, email | Stores `password_hash` (`salt:scryptHex`), `role` (`fan` \| `admin`) |
| `matches` | `id` | PK (`'demo'`) | PK | Tracks `edition`, `innings`, `target`, `last_seq`, `result_text` |
| `balls` | `id` | `UNIQUE(match_id, seq)` | `(match_id, edition, innings, over_num)` | Append-only event log; `is_legal` drives over math |
| `predictions` | `id` | `UNIQUE(match_id, user_id, edition, innings, over_num)` | `(match_id, edition, innings, over_num, scored)` | Enforces one pick per fan per over at the DB layer |
| `chat_messages` | `id` | PK | `(match_id, created_at DESC)` | Ordered history load (last 50 messages) |
| `innings_summaries` | `id` | `UNIQUE(match_id, edition, innings)` | PK, unique | Stores recap text + `highlights_json` (3 highlights) |

### Multi-Dialect Portability (`server/src/db/index.js`)

| Concern | SQL Server (`mssql`) | PostgreSQL (`pg`) | SQLite (`node:sqlite`) |
|---|---|---|---|
| Param placeholders | `?` → `@p1, @p2, ...` | `?` → `$1, $2, ...` | `?` native |
| Booleans (`is_legal`, `is_wicket`) | `BIT` (`true`/`false`) normalized via `Boolean(Number(v))` | `INTEGER` | `INTEGER` |
| Row limiting (`getRecentChat`) | `SELECT TOP (N)` | `LIMIT N` | `LIMIT N` |
| Unique violation codes | `2627`, `2601` | `'23505'` | `'SQLITE_CONSTRAINT_UNIQUE'` |
| DDL execution | Split on `GO` batches | Single `pool.query` | `sqlite.exec` (WAL mode) |
| Default usage | Local VS Code / SSMS | Render production (`DATABASE_URL`) | Fast in-memory contract tests |

---

## 5. Realtime Scaling: From 1 Node to 100,000 Fans

### Already Built (`REDIS_URL` Horizontal Mode)
`server/src/ws/pubsub.js` abstracts broadcast fan-out behind a single `publish` / `subscribe` interface:
- **Single instance (`REDIS_URL` unset):** in-process Node `EventEmitter`.
- **Multi-instance (`REDIS_URL` set):** `ioredis` publisher + subscriber on channel `krikbuzz:match:<matchId>`. `docker-compose.yml` + `nginx.conf` run **2 Node instances (`app1`, `app2`)** behind an Upgrade-aware Nginx load balancer with only `app1` running the simulator (`SIMULATOR_ENABLED=true`).

### What Breaks First at 100,000 Concurrent Fans?

1. **Single-process WS memory & CPU fan-out:** 100k open sockets + repeated `JSON.stringify` per message overwhelms one Node event loop and hits OS file-descriptor/memory limits.
2. **Reconnect thundering herd on the database:** If a mobile network blips and 20,000 fans reconnect simultaneously with `?since=<seq>`, querying the primary DB for every socket exhausts the connection pool (`max: 15`).
3. **Unbounded slow-consumer memory:** A stalled client socket buffers outbound TCP frames in Node RAM until OOM.
4. **In-memory rate limiter drift:** Per-process sliding windows let a user send `5 × N_instances` messages across `N` replicas.

### Production Scaling Blueprint for 100k+ Fans

```text
                       ┌──────────────────────────┐
                       │ CDN (static PWA assets   │
                       │ + cached /api/matches)   │
                       └────────────┬─────────────┘
                                    ▼
                       ┌──────────────────────────┐
                       │ L7 Load Balancer (WS)    │
                       │ (sticky-free, /ws TLS)   │
                       └─┬──────────┬───────────┬─┘
                         ▼          ▼           ▼
                   ┌──────────┐┌──────────┐┌──────────┐
                   │ WS Pod 1 ││ WS Pod 2 ││ WS Pod N │  (~10k–20k conns/pod)
                   └────┬─────┘└────┬─────┘└────┬─────┘
                        └───────────┼───────────┘
                                    ▼
               ┌────────────────────────────────────────┐
               │ Redis Cluster                          │
               │ • Pub/Sub fan-out channels             │
               │ • Replay ring buffer (last 500 balls)  │
               │ • Distributed chat rate-limit counters │
               └────────────────────┬───────────────────┘
                                    │
          ┌─────────────────────────┴─────────────────────────┐
          ▼                                                   ▼
┌───────────────────┐                               ┌───────────────────┐
│ Leader Simulator  │                               │ Primary DB + Read │
│ (single active    │                               │ Replicas (balls,  │
│  worker w/ lease) │                               │ users, preds)     │
└───────────────────┘                               └───────────────────┘
```

**Concrete upgrades at 100k scale:**
- **Pre-serialize once per event:** Serialize the JSON string (or binary MessagePack frame) once per room rather than per client.
- **Redis replay tail:** Store the last 500 balls per match in a Redis Sorted Set keyed by `seq`; only hit the DB when a client's `since` is older than the hot window.
- **Leader-elected simulator:** Run the simulator as a dedicated single worker (Redis lease or queue) so horizontal autoscaling never produces duplicate deliveries.
- **Slow-consumer guard:** Disconnect sockets whose `ws.bufferedAmount` exceeds a threshold (e.g., 1 MB); they catch up cleanly via `?since=<lastSeq>` on reconnect.
- **Distributed rate limit & read replicas:** Move chat rate-limit counters into Redis Lua scripts, and route leaderboard/history reads to DB replicas.

---

## 6. Security & Reliability

- **Password storage:** Random 16-byte salt + `crypto.scryptSync` (64-byte key); verified with `crypto.timingSafeEqual`.
- **Stateless auth tokens:** HS256 JWT signed with `JWT_SECRET` (7-day expiry); signature verified in constant time.
- **Role enforcement:** Public `POST /api/auth/signup` **hardcodes `role: 'fan'`** and ignores any client-supplied `role`. Admin routes check `req.user.role === 'admin'` server-side.
- **SQL injection prevention:** Every query uses parameterized bindings (`@pN` / `$N` / `?`). Dynamic `TOP (N)` / `LIMIT N` values are clamped to safe integers (`1..200`).
- **Stale WebSocket cleanup:** 25-second `ping`/`pong` heartbeat terminates dead connections so rooms never leak memory.
- **LLM resilience:** Every external LLM call uses `AbortSignal.timeout(4000)`. On timeout, HTTP error, or invalid JSON, all 4 AI features (`commentary`, `moderation`, `ask`, `summary`) degrade cleanly to deterministic rules/formatters with zero crash risk.
- **Offline resilience:** Service Worker caches the app shell (`krikbuzz-shell-v1`); client persists the latest match snapshot in `localStorage` and shows an offline banner when `navigator.onLine === false`.

---

## 7. Verification & Observability

| Check | Command | What It Proves |
|---|---|---|
| Health probe | `GET /api/health` | Returns `{"status":"ok"}` for Render uptime checks |
| Unit tests | `npm run test:unit` | Legal-ball overs math, run rate, bucket scoring, scrypt/JWT tampering, AI refusal |
| Contract tests | `npm run test:contract` | Full REST + WS contract, RBAC (`401`/`403`), replay order, lock/duplicate (`409`), rate limit (`429`), moderation (`422`) |
| Full test suite | `npm test` | Runs unit + contract tests on isolated in-memory SQLite |
| 50-client WS load test | `npm run test:load` | Opens 50 concurrent WS clients, triggers `/simulate`, verifies 50/50 receive the exact `seq` under `1000 ms` |

---

## 8. Key Engineering Trade-Offs

| Decision | Chosen Approach | Trade-Off Accepted |
|---|---|---|
| Transport | Native `ws` over Socket.IO | Lower overhead and exact contract control, but manual reconnect/backoff logic in `useMatchSocket` |
| Deployment | Single Node service serving API + WS + static SPA | Zero CORS/proxy complexity on Render free tier, though static assets aren't CDN-edge cached by default |
| Replay store | Query DB directly on reconnect | Zero extra infrastructure locally, though a Redis replay cache is needed for 20k+ simultaneous reconnects |
| Rate limiting | In-memory sliding window per user | Simple and fast on 1 instance; should move to Redis for multi-instance strict enforcement |
| Phone alerts | `ServiceWorkerRegistration.showNotification()` | Works on Android Chrome & installed iOS PWAs with zero VAPID setup; requires open tab / active PWA instead of closed-app background push |
| AI fallback | Deterministic DB formatter + numeric verifier | Slightly less poetic when no LLM key is set, in exchange for 100% uptime and zero hallucinated stats |
