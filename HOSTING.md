# Putting Secret Santa online (Vercel + free Postgres)

This takes about **30–45 minutes**, done once. You need:

- the **GitHub** account where this project's code is stored
- an **email account the app can send from** (see Step 5)
- about 10 minutes for each of the three websites below; all three have free plans

| Service | What it does | Cost |
|---|---|---|
| **Vercel** (vercel.com) | Runs the website | Free "Hobby" plan* |
| **Neon** (added inside Vercel) | The database | Free plan |
| **cron-job.org** | Wakes the app up every minute, so the automatic draw and reminders happen on time | Free |

\* Vercel's free Hobby plan is meant for personal, non-commercial use. An internal office Secret Santa may or may not count as that, so check Vercel's terms or ask your IT team. If it doesn't fit, the paid "Pro" plan works the same way.

> 💡 Keep a note open while you work. You will create two passwords (Step 3) that you need again later.

---

## Step 1: Create a Vercel account

1. Go to **https://vercel.com/signup**.
2. Choose **Hobby**, type your name, and click **Continue with GitHub**. Approve the access request.

## Step 2: Import the project

1. On the Vercel dashboard, click **Add New… → Project**.
2. Find the **secret-santa** repository in the list and click **Import**.
   - If it isn't listed, click **Adjust GitHub App Permissions** and give Vercel access to that repository.
3. **Don't click Deploy yet.** Open the **Environment Variables** section first (Step 3).

## Step 3: Add the settings (Environment Variables)

Add each row below: type the *Key*, paste the *Value*, click **Add**.

| Key | Value |
|---|---|
| `ADMIN_EMAIL` | The Event Manager's email, e.g. `you@yourcompany.com` |
| `ADMIN_PASSWORD` | A strong password, at least 10 characters. **Write it down.** This is the manager login. |
| `CRON_SECRET` | A random string of **at least 32 letters and numbers, without symbols**. Generate one with a password generator (e.g. 1Password, Bitwarden, or https://passwordsgenerator.net with symbols switched off). **Write it down**; you need it in Step 7. |
| `APP_TIMEZONE` | `Asia/Dubai` |
| `SMTP_HOST` | From Step 5 (you can add the email settings later; until then emails are not sent) |
| `SMTP_PORT` | From Step 5, usually `587` |
| `SMTP_USER` | From Step 5 |
| `SMTP_PASS` | From Step 5 |
| `EMAIL_FROM` | e.g. `Secret Santa <santa@yourcompany.com>` |

Leave `APP_URL` out: the app uses your Vercel web address automatically. If you later connect your own address (e.g. `santa.yourcompany.com`), add `APP_URL` = `https://santa.yourcompany.com`.

Now click **Deploy**.

**The first deploy will fail with "✖ No database connected". That's expected.** The next step adds the database.

## Step 4: Add the free database (Neon) and redeploy

1. In your Vercel project, open the **Storage** tab.
2. Click **Create Database** (or **Browse Marketplace**), choose **Neon** (Serverless Postgres), and click **Continue**.
3. Pick the **Free** plan. For the region, choose the one closest to your office. Frankfurt (`eu-central-1`) is usually closest to the UAE.
4. Make sure it is connected to the **secret-santa** project for **all environments** (Production, Preview, Development), then click **Connect**.
   This adds the database settings (such as `DATABASE_URL`) to your project automatically. You don't need to copy anything.
5. Go to the **Deployments** tab, click the **⋯** next to the failed deployment, and click **Redeploy**.

After 1–2 minutes you should see **Ready**. During the deploy the app creates its tables and your Event Manager account by itself. No demo data is added.

Click **Visit** (or the address under **Domains**, e.g. `https://secret-santa-xyz.vercel.app`). **Write down this address.**

## Step 5: Email

The app needs an email account to send invites, login links and reminders. Options:

- **Your company email (recommended).** Ask IT for *SMTP settings* for an address like `santa@yourcompany.com`.
  - Microsoft 365: host `smtp.office365.com`, port `587`. IT may need to enable "Authenticated SMTP" for that mailbox.
  - Google Workspace: host `smtp.gmail.com`, port `587`, using an **App password**.
- **An email-sending service** such as Brevo, Mailgun, SendGrid or Amazon SES. Each gives you SMTP host, port, user and password after sign-up. **Check that the free daily sending limit is higher than your number of employees**: on draw day everyone gets an email at once.

Put the values into Vercel → your project → **Settings → Environment Variables** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`), then **Deployments → ⋯ → Redeploy**. Settings only take effect after a redeploy.

## Step 6: Log in and check

1. Open `https://<your-address>/admin/login` and log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
2. You'll see **Create your Secret Santa event**. Fill it in and click **Create event**.
3. **Test the email first:** go to **Participants → + Add employee**, add *yourself* with a different email address you can check (e.g. a personal one) and tick **Send invite email now**. Check that the invite arrives and the link logs you in.

## Step 7: Turn on the every-minute timer (cron-job.org)

Without this step, the automatic draw and reminders **don't happen**.

1. Sign up at **https://console.cron-job.org/signup** and confirm your email.
2. Click **Create cronjob**.
3. **Title:** `Secret Santa`
4. **URL:** `https://<your-address>/api/cron` (your Vercel address from Step 4 followed by `/api/cron`)
5. **Execution schedule:** **Every 1 minute(s)**
6. Open the **Advanced** tab. Under **Headers**, click **Add**:
   - Key: `Authorization`
   - Value: `Bearer ` followed by your `CRON_SECRET`, e.g. `Bearer a1b2c3…` (the word Bearer, one space, then the secret)
7. Optional: under **Notifications**, tick "notify me when execution fails".
8. Click **Create**.

**Check it works:** after a couple of minutes, open the job's **History**. Each run should show **200 OK**.
- **401** means the `Authorization` value doesn't exactly match `CRON_SECRET` (check the space after `Bearer` and that there are no extra spaces).
- **404** means the URL is wrong.

As a safety net, Vercel also calls the same address once a day by itself. That alone is not enough for a draw at an exact time, so keep cron-job.org on.

## Step 8: Do a small rehearsal (recommended)

Before inviting everyone:

1. Create a test event with the draw **10 minutes from now**, add 3 colleagues who agreed to help (or 3 of your own email addresses), and invite them.
2. Each logs in once (that counts as "joined").
3. Wait for the draw time. Within a minute the Overview page says **Completed on …** and everyone gets the "draw is done" email.
4. When you're happy, go to **Overview → Danger zone → Delete this event…**, type the event name to confirm, and create the real event.

You're live! Upload your employee file on **Bulk upload** and send the invites. 🎄

---

## Day-to-day questions

**How do I update the app after a change?** Changes pushed to the GitHub repository's main branch are deployed by Vercel automatically within a couple of minutes. The database tables are updated during the deploy. If a change would *delete* data, the deploy stops with an error instead, and nothing is lost.

**Where is the data, and how do I back it up?** In Neon: Vercel → **Storage** → your database → **Open in Neon**. Neon keeps a short restore history on the free plan. For an extra copy before the draw, ask IT to run a `pg_dump`, or use Neon's **Branches** to make a copy.

**The first page load is a bit slow.** Neon's free plan pauses the database when nobody uses it; the first visit wakes it up within a second or two. That's normal.

**I forgot the manager password.** In Vercel → Settings → Environment Variables, set a *new* `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then redeploy. A second manager account is created and you can log in with it.

**Can I use our own web address?** Yes: Vercel → your project → **Settings → Domains** → add `santa.yourcompany.com` and follow the DNS instructions (your IT team can do the DNS part). Then set `APP_URL` to `https://santa.yourcompany.com` and redeploy.

**Is it secure?** Traffic is HTTPS, logins use secure cookies, passwords and login links are stored only as scrambled hashes, every manager page checks the manager role on the server, and the timer address only works with your `CRON_SECRET`. Keep `ADMIN_PASSWORD` and `CRON_SECRET` private.
