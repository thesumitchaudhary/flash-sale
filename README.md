# Flash Sale

A concurrency-safe flash sale where 20 sample users compete for 5 units of one product. Reservations last 2 minutes, dummy payment confirms an order, and stock updates live across browsers.

## Features

- One-page React UI with sample-user dropdown, live stock counters, countdown, and dummy Pay
- Atomic PostgreSQL reservations with no overselling
- One active reservation per user
- Automatic expiration and stock release
- Dummy payment with duplicate-request idempotency
- Socket.IO live updates and refresh/reconnect recovery
- BullMQ delayed expiration plus PostgreSQL recovery if Redis jobs are lost

## Technology stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, Axios, Socket.IO Client
- Backend: Node.js, Express, TypeScript, Socket.IO, BullMQ, ioredis
- Database: PostgreSQL with Prisma 7 and `@prisma/adapter-pg`
- Cache/queue: Redis 7
- Local infrastructure: Docker Compose

## Architecture

Modular monolith with Controller-Service-Repository:

```text
Browser  -->  REST / Socket.IO  -->  Express
                                      |
                    Controllers --> Services --> Repositories --> PostgreSQL
                                      |
                                      +--> BullMQ / Redis expiration jobs
                                      +--> Recovery job (startup + interval)
```

- Routes define endpoints
- Controllers handle HTTP
- Services own business logic and transactions
- Repositories run Prisma/SQL
- Queue schedules delayed expiration
- Worker processes expiration
- Recovery job restores missed expirations from PostgreSQL

## Folder structure

```text
flash-sale/
├── frontend/
├── backend/
│   ├── prisma/
│   ├── src/modules/{user,product,reservation,order}
│   ├── src/queues
│   ├── src/workers
│   ├── src/jobs
│   └── scripts/concurrency-test.ts
├── Docker-compose.yaml
└── README.md
```

## Database design

- `User`: sample shoppers with predictable IDs `user-1` ... `user-20`
- `Product`: `totalStock` and `availableStock`
- `Reservation`: `ACTIVE | CONFIRMED | EXPIRED`, `expiresAt`
- `Order`: unique `reservationId`

Database constraints:

- `availableStock >= 0`
- `availableStock <= totalStock`
- partial unique index: one `ACTIVE` reservation per user
- unique `Order.reservationId`
- indexes on reservation status/expiration queries

Inventory invariant:

```text
availableStock + ACTIVE reservations + CONFIRMED orders = totalStock
```

## Local installation

Prerequisites: Node.js 22+, Docker Desktop.

```bash
docker compose -f Docker-compose.yaml up -d
```

Backend:

```bash
cd backend
copy .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

On macOS/Linux use `cp .env.example .env`.

## Environment variables

Backend (`backend/.env`):

| Variable | Purpose |
| --- | --- |
| `PORT` | API port, default `5000`. Render injects this automatically |
| `HOST` | Bind address, default `0.0.0.0` |
| `DATABASE_URL` | Runtime PostgreSQL URL. Local Docker uses host port `5433`. Production uses Neon pooled URL |
| `DIRECT_URL` | Prisma migration URL. Production uses Neon direct URL. Falls back to `DATABASE_URL` |
| `REDIS_HOST` / `REDIS_PORT` | Local Redis |
| `REDIS_URL` | Full Redis URL. Use `rediss://` for Upstash TLS |
| `REDIS_PASSWORD` | Optional Redis password |
| `REDIS_TLS` | Set `true` to force TLS |
| `FRONTEND_URL` | CORS / Socket.IO origin. Comma-separated origins are supported |
| `RESERVATION_TTL_SECONDS` | Default `120` |
| `RECOVERY_INTERVAL_MS` | Default `10000` |

Frontend (`frontend/.env`):

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend origin in production. Leave empty locally to use the Vite proxy |
| `VITE_SOCKET_URL` | Socket.IO origin in production |

Never commit `.env` files.

## Docker Compose

`Docker-compose.yaml` starts:

- PostgreSQL 17 on `127.0.0.1:5433`
- Redis 7 on `6379` with AOF and `noeviction`

## Prisma

Existing config file: `backend/prisma7.config.ts`.

```bash
cd backend
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
```

The seed is idempotent. It inserts missing users/product and does not reset existing stock.

## API

Consistent success:

```json
{ "success": true, "data": {} }
```

Consistent error:

```json
{ "success": false, "error": { "code": "SOLD_OUT", "message": "Product is sold out" } }
```

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | API, database, Redis health |
| GET | `/api/users` | 20 sample users |
| GET | `/api/products` | Product list with stock counters |
| GET | `/api/products/:id` | One product |
| POST | `/api/reservations` | Body: `{ userId, productId }` |
| GET | `/api/reservations/user/:userId` | Restore reservation after refresh |
| POST | `/api/reservations/:id/pay` | Body: `{ userId }` dummy payment |

Typical status codes: `201` created, `200` ok, `400` validation, `403` wrong user, `404` missing, `409` sold out / already reserved / expired.

## Concurrency handling

Reservation uses a PostgreSQL transaction:

1. Lock the user's active reservation, if any
2. Expire it first if `expiresAt <= NOW()`
3. Lock the product row
4. `UPDATE ... SET availableStock = availableStock - 1 WHERE availableStock > 0`
5. Insert the reservation

Payment and expiration lock in the same order: reservation row, then product row. The deadline is checked with the PostgreSQL clock after the lock is acquired.

## Idempotency

- Duplicate reservation attempts for the same user return `409`
- Repeated successful payment returns the existing order
- Expiration updates only `ACTIVE` rows that are actually overdue
- Stock is restored only when `ACTIVE -> EXPIRED` succeeds
- BullMQ job IDs use the reservation ID to avoid duplicate schedules

## Expiration and recovery

- After commit, a delayed BullMQ job is scheduled from `expiresAt`
- If scheduling fails, the reservation still exists in PostgreSQL
- Startup recovery and a periodic recovery job expire overdue `ACTIVE` rows and reschedule missing future jobs
- PostgreSQL remains the source of truth if Redis jobs disappear

## Concurrency testing

Start the API, then:

```bash
cd backend
npx tsx scripts/concurrency-test.ts --reset
```

`--reset` clears reservations/orders and restores the seeded product to 5 units. Do not run it against data you need to keep.

Actual local results from this workspace:

```json
{
  "totalRequests": 20,
  "successfulReservations": 5,
  "soldOutResponses": 15,
  "availableStock": 0,
  "oversoldUnits": 0
}
```

Also passed:

- same-user concurrent reservations
- duplicate payment
- payment after expiration
- concurrent payment and expiration
- duplicate expiration jobs
- recovery after lost Redis jobs
- recovery after queue scheduling loss

Browser checks: reserve, refresh restore, dummy pay, user switch, live connection indicator.

## Technical problem faced

The first Prisma migration file already contained the stock `CHECK` constraint and partial unique index, but those statements were missing from the applied database. A follow-up SQL migration added them so overselling and double active reservations are rejected by PostgreSQL, not only by application code.

## Design decision

PostgreSQL is the source of truth. Redis/BullMQ only schedules expiration. If the process sleeps, a job is lost, or queue scheduling fails after commit, recovery still expires overdue reservations from `expiresAt` and restores stock exactly once.

## Deployment

Verified free-tier notes as of January 2027:

- Frontend: Vercel Hobby
- Backend: Render Free web service
- PostgreSQL: Neon Free
- Redis: Upstash Free is BullMQ-compatible, but idle workers consume the monthly command quota quickly. Render Key Value Free has no persistence.

This application has not been deployed, so there is no live URL yet.

### Backend on Render

- Root directory: `backend`
- Build: `npm install && npm run build`
- Start: `npx prisma migrate deploy && npx prisma db seed && npm start`
- Env:
  - `NODE_ENV=production`
  - `HOST=0.0.0.0`
  - `DATABASE_URL` = Neon pooled connection string
  - `DIRECT_URL` = Neon direct connection string
  - `REDIS_URL` = Upstash `rediss://` URL
  - `FRONTEND_URL` = Vercel origin, for example `https://your-app.vercel.app`

Prisma CLI uses `DIRECT_URL` when set, otherwise `DATABASE_URL`. Keep Neon credentials out of git.

### Frontend on Vercel

- Root directory: `frontend`
- Build: `npm run build`
- Output: `dist`
- Env:
  - `VITE_API_URL` = Render backend URL
  - `VITE_SOCKET_URL` = Render backend URL

### Sleeping backend instances

Render Free web services sleep after 15 minutes without inbound traffic. While asleep:

- HTTP and Socket.IO are unavailable until the next request wakes the service
- The in-process BullMQ worker is stopped
- Overdue reservations stay `ACTIVE` in PostgreSQL until the service wakes
- On startup, recovery expires overdue rows and restores stock

Keep PostgreSQL as the source of truth so a sleeping instance cannot oversell or permanently leak reserved stock.
