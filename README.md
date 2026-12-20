# The Pickle Yard: A Web-Based Court Reservation and Rental Management System for Pickleball Facilities

The Pickle Yard replaces the paper logbook and the group chat at a pickleball court rental business. Staff book courts by the
hour on a visual schedule, record cash and GCash payments, keep customer histories and print receipts. The owner sees what
was earned, how busy each court is and who still owes money. It is a full-stack web application (MongoDB, Express, React and
Node.js) that works on desktops, tablets and phones.

**Contents:** [Screenshots](#screenshots) | [Features](#features) | [Roles](#roles) | [Tech stack](#tech-stack) | [Data model](#data-model) | [Quick start](#quick-start) | [Known limitations](#known-limitations) | [Design notes](#design-notes) | [Developer guide](#developer-guide)

## Screenshots

**Log in**

![Login page](docs/screenshots/01-login.png)

**Dashboard:** today's bookings, money received today (cash and GCash), this month, unpaid balance, the courts on a timeline, revenue and what needs attention.

![Dashboard](docs/screenshots/02-dashboard.png)

**Schedule:** courts across, hours down, with bookings coloured by payment status. Free slots are one click from a new booking.

![Schedule](docs/screenshots/03-schedule.png)

**Reservations:** search and filter by name, code, date, court, status and payment. Admins can export the list to CSV.

![Reservations list](docs/screenshots/05-reservations.png)

**Reservation details:** the price breakdown, add-ons, payments taken, the balance still to collect, and a printable receipt.

![Reservation details](docs/screenshots/04-reservation-details.png)

**Customers** and a customer's **booking history** with how much they have paid and still owe:

![Customers](docs/screenshots/06-customers.png)

![Customer details](docs/screenshots/07-customer-details.png)

**Courts:** rates for off-peak and peak hours, maintenance status, and drag-to-reorder.

![Courts](docs/screenshots/08-courts.png)

## Features

- **Booking.** A schedule grid (courts across, hours down) shows who is playing when. New reservation drawer and a one-tap Walk-in button.
  Fixed one-hour slots; peak and off-peak rates are applied automatically. **Double-booking is impossible**: the database rejects it.
- **Payments.** Part payments, balances, cash or GCash with a reference number, voiding a payment (with a reason), refunds due on cancelled bookings, add-ons such as paddle rental.
- **Reservations.** Search and filter; mark completed, no-show or cancelled; reopen; edit notes; print an acknowledgement receipt.
- **Customers.** Customer list with a full booking history and totals (bookings, paid, owing).
- **Dashboard and reports.** Today at a glance (bookings, money received today by cash or GCash, this month, unpaid balance), courts on a timeline,
  revenue by day or month, court utilization, unpaid balances and refunds due. Reports export to CSV.
- **Administration.** Courts and their rates, optional add-ons, opening and peak hours, business details printed on receipts, and staff accounts.
- **Availability image.** Share a picture of the free slots with customers.
- **Safe by design.** Login with an HttpOnly cookie, hashed passwords, login rate limiting, input validation on every request, a deletion log, and an admin-only CSV export.
- **Phone and tablet friendly.** The sidebar becomes a bottom tab bar on phones. It can be added to a home screen.

## Roles

| | Admin | Staff |
|---|---|---|
| Dashboard, Schedule, Reservations, Customers, Reports | Yes | Yes |
| Create bookings, take payments, cancel, complete, no-show | Yes | Yes |
| Void a payment, delete a reservation for good, export CSV | Yes | No |
| Courts, Add-ons, Settings, Users | Yes | No |

## Tech stack

| Layer | Technology |
|---|---|
| Website | React 19, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form, Recharts, dnd-kit |
| Server | Node.js, Express 5, Zod (validation), JSON Web Tokens in an HttpOnly cookie, bcryptjs, Helmet, express-rate-limit |
| Database | MongoDB (local), Mongoose 9 |
| Quality | Vitest tests (unit tests plus database tests on a temporary in-memory MongoDB), ESLint |

## Data model

Eight MongoDB collections. A reservation stores its payments and add-on lines inside itself, and links to a customer, a court and
the user who created it. Every booked hour is also a document in `slots`, and a unique partial index on court, date and hour is what
makes double-booking impossible.

![Data model: eight collections and how they connect](docs/data-model.png)

| Collection | Holds |
|---|---|
| `users` | Admin and staff accounts (password stored as a bcrypt hash) |
| `courts` | Courts with type, status, peak and off-peak rates, and display order |
| `customers` | Customer records (soft delete with `isActive`) |
| `addonitems` | Rentable extras and their prices |
| `reservations` | Bookings, with embedded `payments[]` and `addOns[]` |
| `slots` | One document per booked hour, with the unique index |
| `settings` | One record of venue details, opening hours and peak hours |
| `deletionlogs` | Who permanently deleted which reservation, when and why |

## Quick start

You need **Node.js 22 or newer** and **MongoDB Community Server** running on your computer (the default install, no login).
A complete step-by-step manual for Windows, from installing the software to logging in, is in [docs/SETUP.md](docs/SETUP.md).
A shorter tool list is in [section 1](#1-installing-the-tools-windows).

**1. Get the code**

```
git clone <https://github.com/AldrichKenneth/pickleball-court-manager>
cd pickleball-manager
```

**2. Start the server** (first terminal)

```
cd server
npm install
copy .env.example .env
```

(On macOS or Linux use `cp .env.example .env`.) Open `server/.env` and set `JWT_SECRET` to a long random string. Generate one with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The server refuses to start while the secret is still the placeholder. Then:

```
npm run seed
npm run seed:demo
npm run dev
```

`npm run seed` creates the first admin account, three courts and default settings. `npm run seed:demo` is optional: it adds sample
customers and about a week of bookings and payments so the screens are not empty (it only runs on an empty database).
You should see `API running on http://localhost:5000`.

**3. Start the website** (second terminal)

```
cd client
npm install
npm run dev
```

**4. Log in.** Open http://localhost:5173 and sign in with:

| Username | Password |
|---|---|
| `admin` | `ChangeMe123!` |

This is the placeholder from `.env.example` (`SEED_ADMIN_USERNAME` and `SEED_ADMIN_PASSWORD`). Change it after you log in: open the user menu
(your name at the bottom of the sidebar) and choose **Change password**. To try the staff role, add a staff user on the **Users** page.

The browser only talks to port 5173. Vite forwards `/api` to the server on port 5000, so there are no CORS problems and the login cookie works.

**Run the checks**

```
cd server
npm test
npm run lint
cd ../client
npm run lint
npm run build
```

## Known limitations

- One venue, local database, and no online payment gateway: cash and GCash payments are recorded by staff, not collected by the system.
- Bookings use fixed one-hour slots, and a booking cannot run past the closing hour (so none crosses midnight).
- No reschedule button: to change the court, date or hours, cancel and rebook (the hours are freed at once).
- The receipt is an acknowledgement receipt, not an official BIR receipt.
- Plain local MongoDB has no multi-document transactions, so booking uses insert-then-rollback (see [Future work](#8-future-work-transactions)).

## Design notes

- Palette from the logo: navy `#0E1A3D`, court green `#1B8045`, pickleball lime `#7ACF27` (the lime is for the live dot and highlights, never for text on white). The tokens live in `client/src/index.css`.
- Font: Plus Jakarta Sans, bundled with the app (works offline). Icons: Lucide, used in the navigation only.
- Navigation: grouped sidebar on desktops (1280px and up), a narrow labelled rail on tablets, a bottom tab bar on phones with a raised New button and a More sheet.
- Dashboard: today at a glance. Four numbers, the courts on a timeline (a row per court on phones), what needs attention, who plays next, and revenue for 7, 30 or 90 days.
- Schedule: courts across, hours down, bookings as blocks that span their hours, a NOW line and shaded peak hours. Phones and tablets get a day strip and court chips (pick one court to give it the whole width). Booking details open as a bottom sheet on phones, slide in on tablets and dock beside the grid on screens 1440px and wider. With the grid focused, the arrow keys move between slots.
- Search: press Ctrl+K (Cmd+K on a Mac) or use the search box to find a customer or a reservation.
- The app can be added to a phone or tablet home screen (icons and manifest are in `client/public`).

## Developer guide

What each area of the app does, in detail:

| Area | State |
|---|---|
| Login | HttpOnly cookie (also accepts a Bearer token for API clients), admin and staff roles. Anyone can change their own password from the menu. |
| Booking | Schedule grid (hour by hour, per court), New reservation drawer, Walk-in button. Double-booking is impossible: a unique partial index on slots rejects it. |
| Reservations | List with filters, details page, payments (add and void), cancel, completed, no-show, reopen, add-ons, notes. Admins can also delete a reservation for good (test bookings, staff mistakes); a log of who deleted what, when and why is kept under Deleted records |
| Customers and catalog | Customers (soft delete, history page), Courts (rates, maintenance, drag to reorder), Add-ons (optional rentals), Settings (open hours, peak hours, business details: venue name, address, contact number, Facebook page and booking link, printed on receipts and the availability image) |
| Dashboard and Reports | Today at a glance, revenue (money collected), court utilization, unpaid balances and refunds due |
| Users (admin) | Add staff, change name or role, reset a forgotten password, switch accounts off (logs them out at once) |
| Phone and tablet | Sidebar becomes a menu button below 1280px wide (the menu footer stays visible). The schedule keeps the real time-by-court grid on every screen, with the time column and court names pinned and a row of court chips to jump to any court (built for 10+ courts). Lists become cards on phones, forms open as bottom sheets, touch targets are at least 44px |
| CSV export (admin) | Reservations (with the current filters) and every report tab have an Export CSV button. Opens correctly in Excel (UTF-8, peso and Filipino names), and cells that start with = + - @ are neutralized so a customer name cannot run as a formula |
| Feedback | Toast messages for results, plain-English field errors, loading placeholders, "Try again" when a page fails to load |
| Receipt | **Print receipt** on a reservation opens a printable A4 acknowledgement receipt in a new tab (page `/reservations/:id/receipt`, business details from Settings, not an official BIR receipt). It reads the normal reservation API, so it has no route of its own on the server |
| Not built | Reschedule. To change the court, date or hours, cancel and rebook (the hours are freed at once) |

## 1. Installing the tools (Windows)

1. **Node.js** 22 or newer (an LTS release) from nodejs.org. Check with `node -v`.
2. **MongoDB Community Server 8.0** from mongodb.com/try/download/community. Choose the MSI installer, keep
   "Install MongoDB as a Service" ticked, and tick **MongoDB Compass** (the visual database browser).
3. **MongoDB Shell (mongosh)** is a separate download from the same site (optional, Compass covers most needs).
4. **MongoDB Database Tools** (separate download) gives you `mongodump` and `mongorestore` for backups.
5. **VS Code**, plus an API client: **Bruno** (free, open source) or Postman's free plan.

Check MongoDB is running: open Compass and connect to `mongodb://127.0.0.1:27017`.

## 2. Folder guide

```
server/
  src/
    models/       the 8 Mongoose collections (User, Court, Customer, AddonItem, Reservation, Slot, Setting, DeletionLog)
    routes/       one file per resource
    services/     business rules shared by routes (booking, slots, reservations, schedule, customers, reports, settings)
    middleware/   auth (cookie or Bearer), role guard, Zod validation, error handler
    lib/          dates (Manila time), pricing, error helpers, shared Zod schemas
    scripts/      seed.js (+ demoData.js), backup.js, reset.js, seedLoad.js (+ loadData.js, loadCheck.js)
  tests/          vitest tests (*.db.test.js need a database and run with npm run test:db)
docs/             API collection (Postman format) and environment file
backups/          created by npm run backup (git-ignored)
test-mock/        a small mock API used to check the screens without a database
client/
  src/
    pages/        one file per screen (Dashboard, Schedule, Reservations, Reports, Users ...)
    components/   Layout (menu, route guards, change password), ui.jsx (Button, Field, Modal, Loading ...),
                  Toast.jsx (messages), charts.jsx, BookingDrawer, ReservationView
    context/      AuthContext
    api/          fetch wrapper
```

## 3. Conventions and business rules

- **Money is whole pesos** (integers). The API rejects decimals. If you ever need centavos, store integer
  centavos or use MongoDB Decimal128. Never store money as floating point.
- **Dates are `"YYYY-MM-DD"` text and hours are integers** (`endHour` is exclusive). "Now" is computed in
  `Asia/Manila` by `server/src/lib/dates.js`. Do not use `new Date()` for booking dates.
- **Errors always look like** `{ "message": "...", "errors": [{ "path": "...", "message": "..." }] }`.
- **Validation** lives in Zod schemas at the top of each route file, applied with `validate({ body, query, params })`.
  Express 5 makes `req.query` read-only, so read parsed values from `req.valid.body`, `req.valid.query`, `req.valid.params`.
- **Business rules go in `services/`**, not in route handlers, so create and schedule share them.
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
- **Reservation rules**:
  - Status moves `reserved` to `completed`, `no_show` or `cancelled`. Completed and no-show can be reopened. Cancelled is final: book again instead.
  - Completed and no-show are only allowed once the booking has started (Manila time). Completing with an unpaid balance is allowed; the balance stays visible.
  - Cancelling frees the hours at once. Payments stay on record and the booking shows **refund due**. An admin records the refund by voiding the payment.
  - Payments cannot exceed the balance. A void keeps the payment in the list (struck through, with a reason) but stops it counting. Only admins can void.
  - Add-ons are copied into the booking (name and price) so a later catalog price change never alters old bookings. They can be edited only while the booking is `reserved`, and never below what was already paid.
  - Notes can be edited at any status. To change court, date or hours, cancel and rebook.
- **Dashboard and report definitions**:
  - **Revenue** is money actually collected: payments that are not voided, counted on the Manila day each payment was received. A deposit paid today for a future booking is today's revenue. Voiding a payment removes it. A cancelled booking's payment counts until an admin voids it (that is the refund).
  - **Utilization** is booked hours divided by available hours. Booked = reserved, completed and no-show hours (cancelled bookings freed theirs). Available = the open hours in Settings, per day, for **active courts only**. A court in maintenance shows no percentage and is left out of the overall figure.
  - **Unpaid** lists bookings that are not cancelled and have an unpaid or partial status, oldest first. Overdue means the play date is before today. Cancelled bookings with money still on record are listed separately as **refunds due** and are not part of the unpaid totals.
  - Endpoints: `GET /api/dashboard/summary?date=`, `GET /api/reports/revenue?from=&to=&groupBy=day|month`, `GET /api/reports/utilization?from=&to=`, `GET /api/reports/unpaid?date=&limit=`. Day grouping is limited to 366 days, month grouping to 60 months. Missing dates default to today in Manila.

## 4. Tests

```
cd server
npm test          # logic, auth, validation, booking, report and user rules; no database needed
npm run test:db   # booking guard, reservations, reports, users, demo and load data, the API collection, against a temporary MongoDB
npm run lint      # ESLint (the client has its own: cd client, npm run lint)
```

`test:db` downloads a MongoDB binary the first time (needs internet once) and runs it in memory, so it never
touches your real data.

### The API collection

`docs/pickleball-manager.postman_collection.json` has every endpoint with example bodies. Import it, plus
`docs/pickleball-manager.postman_environment.json`, into Bruno, Insomnia, Thunder Client or Postman (File, then Import).
Run **Auth, Log in** first; the cookie is kept automatically and the token is also stored for Bearer use. In Postman,
create requests save the new `_id` into the environment so the next request works; in other tools copy the `_id` from the
response into the environment variables (`customerId`, `courtId`, `reservationId` ...).
`collection.db.test.js` checks that every request in the collection still hits a real route, so update the collection
when you add an endpoint.

## 5. Working with data

### A demo week of data

```
cd server
npm run seed:demo
```

Adds 8 customers, the two add-ons and about 65 reservations from 7 days ago to 3 days ahead: completed, no-show,
cancelled (with a refund still due and one already refunded), partial and unpaid balances, evening peaks, GCash and cash.
It **only runs on an empty database** (it never mixes with real bookings). To keep your real data safe, try it in a
separate database. In PowerShell:

```
$env:MONGODB_URI="mongodb://127.0.0.1:27017/pickleball_demo"
npm run seed
npm run seed:demo
npm run dev
```

Close that terminal (or run `Remove-Item Env:MONGODB_URI`) to go back to your real database.

### Start over: reset the data

```
cd server
npm run reset
```

Wipes **everything** in the database and puts the defaults back, like a fresh install: one admin (the username and
password from `server/.env`), default settings, 3 courts and the Walk-in guest. The 3 courts are the seed's, so re-add
or rename yours on the Courts page. Anyone still logged in has to log in again.

```
npm run reset:bookings
```

Keeps your users, courts, settings and add-ons, and deletes only the bookings, payments, booked hours, customers and the
deletion log. Nobody has to log in again.

Both show what will be deleted, then wait until you **type the database name**; anything else cancels. A backup is
taken first (`npm run backup`, so it needs the MongoDB Database Tools); if the backup fails, nothing is deleted.
Add `--no-backup` to skip it, or `--samples` / `--demo` (full reset only) to add the sample customers or the demo week
afterwards:

```
npm run reset -- --samples
```

A misspelled option stops with an error instead of being ignored.

### Two weeks of believable data, or a stress test

Fills a **separate** database with two weeks of believable data for a 4-court venue that is open all day (12 AM to
12 AM, peak 5 PM to 12 AM), so you can look at every screen with realistic numbers. It only runs on a database with
`load` in its name, so it can never touch your real data. In PowerShell:

```
$env:MONGODB_URI="mongodb://127.0.0.1:27017/pickleball_load"
cd server
npm run seed:load
npm run dev
```

What you get: 120 customers, 10 days of history, today, and the next 3 days. A few dozen bookings a day, busy evenings
and quiet nights, a few regulars who book again and again, and some walk-ins (the Walk-in guest). People pay in cash or
GCash when they book or when they play. A few bookings are part-paid or unpaid, and there are some no-shows,
cancellations and refunds. No payment is ever dated in the future, and the coming days are emptier than today because
people have not booked them yet. The data follows a fixed pattern, so rebuilding it on the same day with the same options gives the same result.

When it finishes it prints how long the heaviest screens take to answer (dashboard, schedule, reservation list and
search, customers, reports, CSV exports): under 0.3 s is fast, under 1 s is ok, over that is SLOW. Log in with the admin
from `server/.env` and click through the screens. The venue is named "LOAD TEST" so it cannot be mistaken for the real
one. To go back to your real data, close that terminal or run `Remove-Item Env:MONGODB_URI`.

Options go after `--`:

```
npm run seed:load -- --days=30 --fresh
```

`--days=` how many days of history, 1 to 1095 (default 10), `--customers=` up to 20,000 (default 120), `--courts=` up to 24
(default 4), `--fresh` wipes the load database first (without it, a database that already has data is left alone),
`--no-check` skips the timing report.

**Stress test:** to see how the app copes with a year of a big venue, make it bigger:

```
npm run seed:load -- --days=365 --courts=12 --customers=3000 --fresh
```

The CSV export refuses more than 10,000 reservations at once by design ("narrow the dates"), so on a load this big the
"export everything" line in the report shows HTTP 400.

### Backups

```
cd server
npm run backup
```

Saves the whole database into `backups/<database>-<date>_<time>/` at the project root (Manila time), and prints the
command to restore it. This needs **MongoDB Database Tools** (`mongodump`): download the Windows installer from
https://www.mongodb.com/try/download/database-tools, install it, then open a new terminal. `backups/` is in
`.gitignore`, so customer data never goes to GitHub.

To restore (this replaces the current data with the backup):

```
mongorestore --drop --nsInclude="pickleball_manager.*" "C:\PROJECTS\pickleball-manager\backups\pickleball_manager-2026-12-20_1800"
```

Take one before big changes and copy the `backups` folder to a USB drive or cloud storage now and then.

## 6. Feature notes

### Deleting a reservation (admin only)

`DELETE /api/reservations/:id` (body `{ "reason": "..." }`, optional) removes the reservation, its hours and its payments. Because payments live inside the
reservation, the dashboard, every report, the customer's history and their booking count all drop by exactly that booking. Staff get 403 and never see the
button. Before anything is removed, a row is written to the `deletionlogs` collection (code, customer, court, time, total, amount paid, reason, who and when);
admins read it at `GET /api/reservations/deletions` or under **Deleted records** on the Reservations screen. Reservation codes of deleted bookings are not reused.
Cancelling is still the right choice when the money should stay on record. Customer notes are limited to 120 characters.

### Court order and CSV export

- **Court order**: on the Courts page an admin drags a court by its handle (or uses the arrows, which also work by keyboard and on
  phones). One order for the whole venue: it is used by the schedule columns, the court drop-downs, and the utilization report.
  New courts go to the end. `PUT /api/courts/order` takes `{ ids: [...] }` with every court once.
- **CSV export** is admin only (staff get 403 and never see the buttons): `GET /api/reservations/export` (same filters as the list,
  no paging, up to 10,000 rows) and `GET /api/reports/{revenue,utilization,unpaid,refunds}/export`. Excel tip: phone numbers that start
  with 0 may lose the zero when a CSV is opened by double-click; use Data > From Text/CSV and set the column to Text to keep it.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| `Could not connect to MongoDB` | Start the service: Windows Services -> MongoDB Server -> Start |
| `JWT_SECRET is missing or too short` | Create `server/.env` from `.env.example` and set the secret |
| Login works in Bruno but not in the browser | Use http://localhost:5173, not port 5000, so the proxy and cookie apply |
| Port already in use | Change `PORT` in `.env` and the proxy target in `client/vite.config.js` |
| `E11000 duplicate key` on seed | Harmless; the record already exists |
| `mongodump was not found` | Install MongoDB Database Tools (section 5, Backups), then open a new terminal |
| `seed:demo` says the database already has reservations | By design. Use a separate database (section 5, A demo week of data) |
| A staff member cannot log in | Admin, Users page: check they are not switched off, then Reset password |
| Forgot the admin password and no other admin exists | In `server/.env` set `SEED_ADMIN_USERNAME` to a new name and run `npm run seed` to create a fresh admin |

## 8. Future work: transactions

Plain local MongoDB has no multi-document transactions, which is why booking uses insert-then-rollback.
To switch, run `mongod` as a single-node replica set (`--replSet rs0`, then `rs.initiate()`) and wrap the body of
the booking service in `session.withTransaction()`. Only the booking service changes.
