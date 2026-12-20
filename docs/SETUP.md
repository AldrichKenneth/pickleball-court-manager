# The Pickle Yard: Setup Manual (Windows, localhost)

This manual takes you from a blank Windows computer to a running system on localhost. Nothing is put online: the website runs at
http://localhost:5173, the server on port 5000, and the data is stored in a MongoDB database on your own computer.
Allow 30 to 45 minutes the first time.

**Contents:** [1. Install the software](#part-1-install-the-software) | [2. Set up VS Code](#part-2-set-up-vs-code) | [3. Download the project](#part-3-download-the-project-clone) | [4. Set up and start the server](#part-4-set-up-and-start-the-server) | [5. Start the website](#part-5-start-the-website) | [6. Open and log in](#part-6-open-and-log-in) | [7. Everyday use](#part-7-everyday-use) | [8. Useful extras](#part-8-useful-extras) | [9. Fixing common problems](#part-9-fixing-common-problems) | [Cheat sheet](#quick-cheat-sheet)

## Part 1: Install the software

Install these five programs in order. Accept the default options unless a step says otherwise.

| # | Software | Where to get it | Why you need it |
|---|---|---|---|
| 1 | Git | git-scm.com/downloads | Downloads (clones) the project from GitHub |
| 2 | Node.js 22 or newer (LTS) | nodejs.org | Runs the server and the website |
| 3 | MongoDB Community Server 8.0 | mongodb.com/try/download/community | The database |
| 4 | MongoDB Compass | Comes with MongoDB (see below) | Lets you look inside the database |
| 5 | Visual Studio Code | code.visualstudio.com | Where you open the project and run commands |

**Installing MongoDB**

1. Download the MSI installer.
2. When it asks about setup type, choose **Complete**.
3. Keep **"Install MongoDB as a Service"** ticked. MongoDB then starts by itself whenever your computer starts.
4. Keep **"Install MongoDB Compass"** ticked.

**Check that everything installed**

1. Restart your computer, or at least close all open windows.
2. Open VS Code and press **Ctrl + `** (the key under Esc) to open the terminal.
3. Type these one line at a time and press Enter after each:

```
git --version
node -v
npm -v
```

Each command should print a version number, and `node -v` must show **v22 or higher**. If a command says "not recognized", that
program is not installed properly: reinstall it and restart.

**Check that MongoDB is running**

1. Open MongoDB Compass.
2. Connect to `mongodb://127.0.0.1:27017`.
3. If it connects and lists databases such as `admin` and `local`, MongoDB is running.

## Part 2: Set up VS Code

Two extensions make the code easier to work with. Open VS Code, click the Extensions icon on the left (four squares), search for
each name, and click Install.

- **ESLint**: underlines code problems.
- **Tailwind CSS IntelliSense**: helps with the website's styling.

Optional: Postman or Thunder Client, if you want to test the server's API directly.

## Part 3: Download the project (clone)

Cloning copies the project from GitHub into a folder on your computer and opens it in VS Code.

1. Open the project's page on GitHub in your browser.
2. Click the green **Code** button and copy the address that ends in `.git`.
3. In VS Code, press **Ctrl + Shift + P**, type `Git: Clone`, and press Enter.
4. Paste the address and press Enter.
5. Choose a folder to save it in, for example `C:\PROJECTS`, then click **Select as Repository Destination**.
6. When VS Code asks "Would you like to open the cloned repository?", click **Open**.
7. If it asks "Do you trust the authors?", click **Yes, I trust the authors**.

You should now see the folders `client`, `server` and `docs` in VS Code's left panel. Open the terminal with **Ctrl + `**.

**If you prefer the terminal:** in PowerShell, run these one at a time:

```
git clone <repository-url>
cd pickleball-manager
code .
```

**If npm says "running scripts is disabled":** run this once, then try again.

```
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

## Part 4: Set up and start the server

All commands go in the VS Code terminal. Type one line at a time and press Enter after each.

**Step 1: Install the server's packages**

```
cd server
npm install
```

Wait until it finishes. This can take a minute.

**Step 2: Create your settings file**

```
copy .env.example .env
```

On Mac or Linux, use `cp .env.example .env`.

**Step 3: Create a secret key**

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

It prints a long random text. Copy it.

**Step 4: Put the secret into the settings file**

1. In VS Code's left panel, open the `server` folder and click the file `.env`.
2. Find the line `JWT_SECRET=change-me-to-a-long-random-string`.
3. Replace everything after the `=` with the text you copied.
4. Press **Ctrl + S** to save.

The server refuses to start while the secret is still the placeholder. Never share your `.env` file or upload it to GitHub: it stays
on your computer only. If you want your own admin password from the start, also change `SEED_ADMIN_PASSWORD` in this file now,
before Step 5.

**Step 5: Create the first data**

```
npm run seed
```

This creates the admin account, three courts and the default settings. Optional: to fill the system with a week of sample
customers and bookings so the screens are not empty, also run:

```
npm run seed:demo
```

**Step 6: Start the server**

```
npm run dev
```

You should see this line:

```
API running on http://localhost:5000  (database: pickleball_manager)
```

Leave this terminal open: the server runs in it.

## Part 5: Start the website

1. In the terminal panel, click the **+** button to open a second terminal. The server keeps running in the first one.
2. Type these one at a time:

```
cd client
npm install
npm run dev
```

3. Wait for the line `Local: http://localhost:5173/`.

## Part 6: Open and log in

1. Open your browser and go to **http://localhost:5173**.
2. Log in with the default admin account:

| Username | Password |
|---|---|
| `admin` | `ChangeMe123!` |

If you changed `SEED_ADMIN_PASSWORD` in Part 4, use that password instead.

3. Change the password right away: click your name at the bottom of the sidebar, then choose **Change password**.

Always use port **5173**. Port 5000 is the server only and does not show the website.

## Part 7: Everyday use

After the first setup you only start the server and the website; MongoDB starts by itself. Both terminals must stay running,
because closing one stops that half of the system.

**Starting the system again later**

Open the project in VS Code, then run this in Terminal 1:

```
cd server
npm run dev
```

Click **+** for a second terminal and run this in Terminal 2:

```
cd client
npm run dev
```

Then open http://localhost:5173. You do not need `npm install` or `npm run seed` again.

**Stopping the system:** click in each terminal and press **Ctrl + C**.

## Part 8: Useful extras

**Look at the data.** Open Compass, connect to `mongodb://127.0.0.1:27017`, and open the `pickleball_manager` database. How the
collections connect is drawn in the [data model](../README.md#data-model).

**Run the automated checks.** Everything should pass; lint warnings are fine.

```
cd server
npm test
npm run lint
cd ..\client
npm run lint
npm run build
```

**Realistic demo data (separate database).** This builds a believable 4-court venue with a few weeks of bookings without touching
your real data. Stop the server first, then run:

```
cd server
$env:MONGODB_URI="mongodb://127.0.0.1:27017/pickleball_load"
npm run seed:load -- --fresh
npm run dev
```

When you finish, close that terminal; that puts you back on your normal database. Log in with the `SEED_ADMIN_PASSWORD` from `.env`.

**Start over with empty data.** This makes a backup first and asks you to type the database name to confirm:

```
cd server
npm run reset
```

To clear only the bookings and customers but keep your courts and settings, run `npm run reset:bookings` instead.

**Test the API.** The `docs` folder has a ready-made collection (`pickleball-manager.postman_collection.json`) and environment file.
Import both into Postman, choose the environment, and run **Auth, Log in** first.

**Get updates later.** Run `git pull`. If the update changed `package.json`, also run `npm install` in `server` and in `client`.

## Part 9: Fixing common problems

| What you see | What to do |
|---|---|
| `Could not connect to MongoDB` | MongoDB is not running. Press Win + R, type `services.msc`, find MongoDB Server, and click Start. |
| `JWT_SECRET is missing or too short` | Redo Part 4, Steps 2 to 4. |
| `npm` or `node` "not recognized" | Close VS Code, restart it, and try again. If it is still not found, reinstall Node.js. |
| "Running scripts is disabled" | Run the `Set-ExecutionPolicy` command from Part 3. |
| Page will not load or shows an error | Check that both terminals are running, and use port 5173. |
| "Wrong username or password" | Use `admin` and the password from your `.env` at the time you ran `npm run seed`. A password changed in the app overrides it. |
| "Port already in use" | Another program is using the port. Close it, or change `PORT` in `.env` and the proxy line in `client/vite.config.js`. |
| `E11000 duplicate key` when seeding | Harmless: the record already exists. |
| `seed:demo` says the database already has reservations | By design. Use a separate database, or run `npm run reset` first. |
| Forgot the admin password and no other admin exists | In `server/.env` set `SEED_ADMIN_USERNAME` to a new name, then run `npm run seed` to create a fresh admin. |

## Quick cheat sheet

| Task | Command | Folder |
|---|---|---|
| Install packages (first time only) | `npm install` | `server`, then `client` |
| Create settings file (first time only) | `copy .env.example .env` | `server` |
| Create first data (first time only) | `npm run seed` | `server` |
| Start the server | `npm run dev` | `server` |
| Start the website | `npm run dev` | `client` |
| Open the system | http://localhost:5173 | Browser |
| Stop anything | Ctrl + C | In its terminal |
