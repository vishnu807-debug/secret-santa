# 🎅 Office Secret Santa

A simple, secure, phone-friendly Secret Santa website for your office (20–200 people).

**How it works**

1. The **Event Manager** creates the event: name, budget (AED), "join by" deadline, draw date and time, gift exchange date and reveal date.
2. The manager uploads all employees from Excel or CSV and (optionally) sets rules such as "no same-department matches".
3. Employees get an **email invite with a one-time login link** (no passwords), log in, and fill in a short profile.
4. At the draw date and time, **the system runs the draw by itself**. Nobody has to press anything.
5. Everyone gets a private email: *"The draw is done! Log in to see who you're Secret Santa for"*. The email never contains a name.
6. Each employee sees **only** their giftee's profile plus gift suggestions. They can ask their giftee anonymous questions.
7. On reveal day, everyone can see who their own Secret Santa was, with a little animation.

---

> **Putting it online?** Follow **[HOSTING.md](HOSTING.md)**: click-by-click steps for Vercel + a free Neon database. You don't need Part 1 for that.

## Part 1: Try it on your own computer (optional, about 20 minutes)

### Step 1: Install Node.js (once)

Node.js is the engine that runs the app.

- Go to https://nodejs.org, download the **LTS** version (22 or newer) and install it with the default options.
- To check it worked, open a terminal and type the command below. It should print a version number such as `v22.x.x`.
  - **Mac:** press ⌘ + Space, type *Terminal*, press Enter.
  - **Windows:** press the Windows key, type *PowerShell*, press Enter.

```bash
node -v
```

### Step 2: Open the project folder in the terminal

Replace the path with where the `secret-santa` folder is on your computer:

```bash
cd path/to/secret-santa
```

> Tip: on Mac you can type `cd ` (with a space) and then drag the folder into the Terminal window.

### Step 3: Create your settings file (once)

The app's settings live in a file called `.env`. Make it from the example:

**Mac / Linux:**

```bash
cp .env.example .env
```

**Windows (PowerShell):**

```bash
copy .env.example .env
```

Open `.env` in any text editor (Notepad, TextEdit) and change:

- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: the Event Manager login.
- `DATABASE_URL` and `DIRECT_URL`: the app needs a **Postgres** database. The easiest option is a free one from **https://neon.tech**: sign up, create a project called `santa-dev`, click **Connect**, copy the connection string (it starts with `postgresql://`), and paste it into **both** lines. Use a *separate* database from your live one.

### Step 4: Install and set up (once)

This downloads the building blocks, creates the tables in your database and creates the manager account (no demo data):

```bash
npm run setup
```

### Step 5: Start the demo

```bash
npm run demo
```

This **empties your local database** (it only works on a database on your own computer and refuses anything else, so it can never wipe the live data), then creates:
- the Event Manager account (from your `.env`)
- a demo event whose **draw runs automatically 5 minutes from now**
- the 12 sample employees from `samples/sample-employees.csv`, in 3 departments. 11 of them have already "joined"; Yusuf Demir has not, so you can see how latecomers are handled.

> `npm run demo` only works with a Postgres database **on your own computer** (`localhost`): it refuses to empty any database elsewhere. With a Neon database, use `npm run dev` instead, then log in as manager and create an event with the draw a few minutes ahead.

Leave the terminal window open (the app runs as long as it is open). Then open **http://localhost:3000** in your browser.

| Who | Where | Login |
|---|---|---|
| Event Manager | http://localhost:3000/admin/login | the email and password from your `.env` (default `manager@example.com` / `ChangeMe-Santa-2026`) |
| Employee | http://localhost:3000/login | type e.g. `aisha.rahman@example.com`. On your computer emails are **not sent**: they are printed in the terminal. Copy the link that starts with `http://localhost:3000/auth/verify?token=…` into your browser. |

**Watch the automatic draw:** wait for the countdown on the manager page to reach zero. Within a minute the terminal shows `[scheduler] draw … done (11 participants)`, the "draw is done" emails are printed, and the manager page says *Completed on …*. Log in as an employee to see your giftee.

**See the reveal page without waiting a week.** Open a second terminal in the same folder and run:

```bash
npm run demo:reveal
```

Then open http://localhost:3000/me/reveal as an employee.

To stop the app, click the terminal window and press **Ctrl + C**. To start it again later *without* wiping data:

```bash
npm run dev
```

### Run the automatic checks (tests)

```bash
npm test
```

(The tests need their own empty Postgres database whose name contains "test". Set `TEST_DATABASE_URL` to it; they never touch any other database.)

This runs 76 checks, including:
- the draw algorithm, run **1,000+ times** for groups of 3, 4, 10, 57 and 200 people, with and without rules. Every run must give one single loop: everyone gives and receives exactly once, nobody gets themselves, no A↔B pairs, and all rules are respected.
- the automatic draw can **never run twice**, even when triggered at the same moment from several places
- **privacy**: an employee's data never includes anyone else's assignment, or their own Santa before reveal day; employees can't open manager pages; login links work once and expire
- upload validation (missing fields, bad emails, duplicates, unknown manager emails)
- gift suggestions (budget, avoid-list, no alcohol or pork in the catalogue)

---

## Part 2: Using the app (Event Manager guide)

**Overview** page
- Edit event settings (allowed only until the draw runs).
- Draw status: *Scheduled for …* with a countdown, then *Completed on …*.
- **Run draw now**: manual fallback if you don't want to wait.
- **Redraw**: everyone gets a new giftee. Allowed until you press **Lock results**. Both buttons ask for confirmation.
- **Show assignments**: the full "who gifts whom" list, hidden behind a confirmation. Each viewing is recorded in the audit log.

**Bulk upload** page
1. Download the template (Excel or CSV). Columns: Employee Name\*, Email\*, Department\*, Employee ID, Manager Email, Gender, Age Range (\* = required).
2. Upload your file. A preview shows each row in **green** (OK) or **red** (with the reason).
3. Fix red cells directly in the preview and press **Re-check rows**, or simply import the valid rows and skip the rest.
4. You get a summary (*X added, Y updated, Z skipped*) and can download an error report.
5. Tick **Send invites now** to email everyone new straight away, or invite later from the Participants page.
- Uploading the same email again **updates** that person instead of creating a duplicate.
- New department names are created automatically. Rename or merge them on the **Departments** page.

**Participants** page: status for each person (*Not invited, Invited, Joined, Profile completed, Gift purchased*), a department filter, search, add, edit, remove and "Resend link".

**Rules** page (all optional): no same-department matches, no manager ↔ direct-report matches (uses the Manager Email column), and custom "A must not get B" pairs. If the rules make the draw impossible, the draw **does not run** and you get an email naming the rule that blocks it. Fix it and press **Run draw now**.

**Late changes (after the draw)**
- *Add a person*: they are slotted into the loop (X → **New** → Y), so only one existing person (X) gets a new giftee, and X is emailed.
- *Remove a person*: their Santa is linked directly to their giftee, and that Santa is emailed.
- If a change would break a rule, you are asked whether to do a full redraw or to accept that one link anyway.

**Audit log**: every draw, redraw, lock, import, late change and assignment viewing, with who did it and when.

**What happens automatically**
- At the draw time: the draw, emails to everyone, and an email to you listing anyone who didn't join in time. They are left out, and you can add them later as a late change.
- 2 days before the draw: a reminder to people who haven't joined yet.
- 3 days before the exchange: a reminder to people who haven't ticked "Gift purchased".
- On reveal day: an email saying the Santas are revealed.

**Privacy**
- Employees only ever receive their own giftee's name, department, interests, wishlist and avoid-list. This is enforced by the server, not just hidden on screen.
- Gender and age range are used **only** to rank gift suggestions. Only the manager can see them.
- The manager screens never show the content of anonymous Q&A messages.
- Login links work once, expire after 15 minutes and are rate-limited. Passwords and login tokens are stored only in scrambled (hashed) form.

---

## Part 3: Going live

Follow **[HOSTING.md](HOSTING.md)**. It walks through Vercel (website), Neon (free Postgres database), email settings, and cron-job.org (the every-minute timer that triggers the automatic draw and reminders), plus a rehearsal before the real event.

Prefer your own server instead of Vercel? Any machine with Node.js 22 and a Postgres database works:

```bash
npm run setup
```

```bash
npm run build && npm start
```

Here the built-in timer runs inside the app, so cron-job.org isn't needed. Run only one copy of the app, and put HTTPS in front of it (for example with Caddy).

### Optional: AI "More ideas"

Put an Anthropic API key in `.env` as `ANTHROPIC_API_KEY="sk-ant-…"` and restart. Santas then see a **✨ More ideas** button. Only anonymous information is sent: interest tags, age range, budget and the avoid-list. Never names, emails, departments or wishlists. Leave the key empty to hide the button.

---

## Settings reference (`.env`)

| Setting | What it does |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | The Postgres database. On Vercel these are filled in automatically when you connect Neon. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Manager login, created on first `npm run db:seed`. |
| `APP_URL` | Public web address used in email links. On Vercel, leave it out to use the project's address. |
| `APP_TIMEZONE` | Time zone for showing dates (default `Asia/Dubai`). |
| `SMTP_*`, `EMAIL_FROM` | Email sending. Leave `SMTP_HOST` empty to print emails in the terminal instead. |
| `CRON_SECRET` | Password for `/api/cron`, the address the every-minute timer calls (needed on Vercel). |
| `DISABLE_SCHEDULER` | Set to `1` to turn off the built-in every-minute timer (it is off automatically on Vercel). |
| `ANTHROPIC_API_KEY` | Optional, enables "More ideas". |

## Troubleshooting

- **"Port 3000 is already in use"**: the app is already running in another terminal window. Close that one first.
- **The login link says "invalid or expired"**: links work once and only for 15 minutes. Request a new one at `/login`.
- **The draw didn't run**: the Overview page shows the reason (for example, fewer than 3 people joined, or a rule makes it impossible). Fix it and press **Run draw now**. Make sure the app was running at the draw time. If not, it runs within a minute of starting again.
- **Forgot the manager password**: put a new `ADMIN_PASSWORD` and a *new* `ADMIN_EMAIL` in `.env`, then run `npm run db:seed` to create an additional manager account.

