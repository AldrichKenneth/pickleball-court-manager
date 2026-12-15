# Pickleball Court Rental Manager

Admin and staff web app for booking pickleball courts by the hour, recording payments and seeing daily revenue.
MERN stack: MongoDB (local), Express 5, React 19 (Vite), Node.js. Plain JavaScript.

## What is in this starter

| Area | State |
|---|---|
| Database models | All 7 collections, including the unique partial index that prevents double-booking |
| Login | HttpOnly cookie (also accepts a Bearer token for API clients), admin and staff roles |
| API (working) | `/api/auth`, `/users` (admin), `/courts`, `/customers` (incl. `/customers/walk-in`), `/settings`, `/addons`, `/schedule`, `/availability` (incl. `/availability/walk-in`), `/reservations` (list, create, details, edit, cancel, status, payments) |
| API (placeholders, return 501) | `/dashboard`, `/reports`, and the stretch routes `/reservations/:id/reschedule` and `/receipt` |
| Reservation lifecycle | `server/src/services/reservationService.js`: payments (add, void), cancel, completed / no-show / reopen, edit notes and add-ons, list with filters |
| Booking guard | `server/src/services/slotService.js`: insert slots, roll back on conflict, discard on failed create, release on cancel |
| Booking service | `server/src/services/bookingService.js`: window rules, per-hour pricing, deposit, `PB-YYYYMMDD-NNN` code |
| Schedule | `server/src/services/scheduleService.js`: builds the court-by-hour grid, free ranges, walk-in court choice |
| Frontend | Login, app shell with role-aware sidebar, Courts, Customers (with detail page), Settings, Add-ons, Reservations (list and details), and the **Schedule grid with the New reservation drawer and Walk-in button**; placeholders for Dashboard, Reports and Users |
| Tests | Logic, auth and API tests (run now); database tests for the booking guard (run on your machine) |

Everything else follows `Pickleball_Court_Manager_Project_Plan.docx` (the 5-day plan, full schema and API list).

## 1. Install the tools (Windows)

1. **Node.js LTS** (version 24 or 26) from nodejs.org. Check with `node -v`.
2. **MongoDB Community Server 8.0** from mongodb.com/try/download/community. Choose the MSI installer, keep
   "Install MongoDB as a Service" ticked, and tick **MongoDB Compass** (the visual database browser).
3. **MongoDB Shell (mongosh)** is a separate download from the same site (optional, Compass covers most needs).
4. **MongoDB Database Tools** (separate download) gives you `mongodump` and `mongorestore` for backups.
5. **VS Code**, plus an API client: **Bruno** (free, open source) or Postman's free plan.

Check MongoDB is running: open Compass and connect to `mongodb://127.0.0.1:27017`.

## 2. Set up the project

Open the `pickleball-manager` folder in VS Code, then open two terminals (Terminal -> New Terminal).

**Terminal 1: server**

```
cd server
npm install
copy .env.example .env
```

Edit `.env`: set `JWT_SECRET` to a long random string. Generate one with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then create the first admin, three sample courts and default settings, and start the API:

```
npm run seed
npm run dev
```

Add `npm run seed:samples` first if you also want sample customers and paddle/ball add-ons.
You should see `API running on http://localhost:5000`.

**Terminal 2: client**

```
cd client
npm install
npm run dev
```

Open http://localhost:5173 and log in with the admin from `.env` (default `admin` / `ChangeMe123!`).
Change that password soon (`PATCH /api/auth/password`, or a Settings screen you add).

The browser only talks to port 5173. Vite forwards `/api` to the server on port 5000, so there are no CORS
problems and the login cookie works.

## 3. Folder guide

```
server/
  src/
    models/       the 7 Mongoose collections
    routes/       one file per resource (planned.js = placeholders for later days)
    services/     business rules shared by routes (slotService.js now; bookingService, paymentService later)
    middleware/   auth (cookie or Bearer), role guard, Zod validation, error handler
    lib/          dates (Manila time), pricing, error helpers, shared Zod schemas
    scripts/      seed.js
  tests/          vitest tests
client/
  src/
    pages/        Login, Courts (reference), Placeholder
    components/   Layout (sidebar and route guards), ui.jsx (Button, Field, Modal ...)
    context/      AuthContext
    api/          fetch wrapper
```

## 4. Conventions to keep

- **Money is whole pesos** (integers). The API rejects decimals. If you ever need centavos, store integer
  centavos or use MongoDB Decimal128. Never store money as floating point.
- **Dates are `"YYYY-MM-DD"` text and hours are integers** (`endHour` is exclusive). "Now" is computed in
  `Asia/Manila` by `server/src/lib/dates.js`. Do not use `new Date()` for booking dates.
- **Errors always look like** `{ "message": "...", "errors": [{ "path": "...", "message": "..." }] }`.
- **Validation** lives in Zod schemas at the top of each route file, applied with `validate({ body, query, params })`.
  Express 5 makes `req.query` read-only, so read parsed values from `req.valid.body`, `req.valid.query`, `req.valid.params`.
- **Business rules go in `services/`**, not in route handlers, so create, reschedule and schedule share them.
- **Express 5**: async handlers can simply `throw`; no try/catch or wrapper needed. Use the helpers in `lib/errors.js`.
- **Booking order**: generate the reservation `_id` first (`newId()`), call `reserveSlots(...)`, then create the
  reservation document with that same `_id`. If creating the reservation fails, call `discardSlots(id)` (it deletes
  the slots, because no reservation exists to own them). `releaseSlots(id)` is only for cancelling a real reservation:
  it keeps the slot rows as history and frees the hours.
- **Reservation code**: `PB-YYYYMMDD-NNN`, where the date is the **play date** and NNN counts up within that date.
- **Walk-in guest**: one shared customer named `Walk-in guest`, created by `npm run seed` or on first use.
  `GET /api/availability/walk-in` returns today, the current Manila hour, the first free active court and that
  customer, for the Walk-in button.
- **Unknown fields are rejected** on `POST /api/reservations` (`z.strictObject`).
- **Reservation rules (Day 3)**:
  - Status moves `reserved` to `completed`, `no_show` or `cancelled`. Completed and no-show can be reopened. Cancelled is final: book again instead.
  - Completed and no-show are only allowed once the booking has started (Manila time). Completing with an unpaid balance is allowed; the balance stays visible.
  - Cancelling frees the hours at once. Payments stay on record and the booking shows **refund due**. An admin records the refund by voiding the payment.
  - Payments cannot exceed the balance. A void keeps the payment in the list (struck through, with a reason) but stops it counting. Only admins can void.
  - Add-ons are copied into the booking (name and price) so a later catalog price change never alters old bookings. They can be edited only while the booking is `reserved`, and never below what was already paid.
  - Notes can be edited at any status. To change court, date or hours, cancel and rebook.
- **Dashboard and report definitions (Day 4)**:
  - **Revenue** is money actually collected: payments that are not voided, counted on the Manila day each payment was received. A deposit paid today for a future booking is today's revenue. Voiding a payment removes it. A cancelled booking's payment counts until an admin voids it (that is the refund).
  - **Utilization** is booked hours divided by available hours. Booked = reserved, completed and no-show hours (cancelled bookings freed theirs). Available = the open hours in Settings, per day, for **active courts only**. A court in maintenance shows no percentage and is left out of the overall figure.
  - **Unpaid** lists bookings that are not cancelled and have an unpaid or partial status, oldest first. Overdue means the play date is before today. Cancelled bookings with money still on record are listed separately as **refunds due** and are not part of the unpaid totals.
  - Endpoints: `GET /api/dashboard/summary?date=`, `GET /api/reports/revenue?from=&to=&groupBy=day|month`, `GET /api/reports/utilization?from=&to=`, `GET /api/reports/unpaid?date=&limit=`. Day grouping is limited to 366 days, month grouping to 60 months. Missing dates default to today in Manila.

## 5. Tests

```
cd server
npm test          # logic, auth, validation, booking and report-rule tests; no database needed
npm run test:db   # booking guard, reservation flow and report totals against a temporary MongoDB
```

`test:db` downloads a MongoDB binary the first time (needs internet once) and runs it in memory, so it never
touches your real data. These database tests were written but could not be run where this starter was built,
so run them as soon as you copy the Day 2 files; if one fails, send me the output before building on it.
`booking.db.test.js`, `reservations.db.test.js` and `lifecycle.db.test.js` passed on your machine; `reports.db.test.js` (new, Day 4) has not been run yet.

For endpoint testing, create a Bruno (or Postman) collection with an environment variable `baseUrl =
http://localhost:5000/api`. Log in once; the cookie is kept automatically. Alternatively copy the `token` from the
login response and send it as `Authorization: Bearer <token>`.

## 6. Optional: shadcn/ui

`client/src/components/ui.jsx` has a few plain Tailwind components so the starter works out of the box. To use
shadcn/ui instead, run `npx shadcn@latest init` inside `client` (the `@` alias and Tailwind v4 are already set up),
then `npx shadcn@latest add button input dialog table`. Swap components page by page.

## 7. Backups

```
mongodump --db pickleball_manager --out backups\2026-12-20
mongorestore --db pickleball_manager --drop backups\2026-12-20\pickleball_manager
```

Take one before big changes. Add `backups/` to `.gitignore` (already done).

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| `Could not connect to MongoDB` | Start the service: Windows Services -> MongoDB Server -> Start |
| `JWT_SECRET is missing or too short` | Create `server/.env` from `.env.example` and set the secret |
| Login works in Bruno but not in the browser | Use http://localhost:5173, not port 5000, so the proxy and cookie apply |
| Port already in use | Change `PORT` in `.env` and the proxy target in `client/vite.config.js` |
| `E11000 duplicate key` on seed | Harmless; the record already exists |

## 9. Later: transactions

Plain local MongoDB has no multi-document transactions, which is why booking uses insert-then-rollback.
To switch, run `mongod` as a single-node replica set (`--replSet rs0`, then `rs.initiate()`) and wrap the body of
the booking service in `session.withTransaction()`. Only the booking service changes.
