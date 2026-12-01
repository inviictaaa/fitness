# FitCrew

A fitness accountability site for your crew: a feed for workouts and progress photos, a daily checklist with water tracking, a shared crew board, and an admin page. It's plain HTML/CSS/JS, so it hosts free on GitHub Pages. Supabase (free tier) stores the accounts, posts, photos, and tracker data online.

## Setup (about 15 minutes)

### 1. Create the database
1. Make a free project at https://supabase.com (pick any region, save the database password).
2. **Authentication → Providers → Email**: keep Email enabled and turn **off "Confirm email"**. Logins are username + password, so there are no confirmation emails.
3. **SQL Editor → New query**: paste all of `supabase/schema.sql` and click **Run**.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `js/config.js`. (The anon key is meant to be public. Never use the `service_role` key.)

### 2. Put it on GitHub Pages
1. Create a repo and upload everything in this folder (keep the folder structure).
2. **Settings → Pages → Build and deployment**: Deploy from a branch → `main` / `(root)` → Save.
3. Your site will be at `https://YOURNAME.github.io/REPO/` after a minute or two.
4. In Supabase, **Authentication → URL Configuration**, set **Site URL** to that address.

### 3. Make yourself admin
1. Open your site and **Sign up** with your username.
2. In the Supabase SQL Editor run:
   `update public.profiles set is_admin = true where username = 'yourname';`
3. Reload the site. An **Admin** tab appears.

### 4. Invite people
In **Admin → Invite code**, set a code and share it with your crew. Without one, anyone who finds the URL can sign up.

## What's in it
- **Feed**: workout posts, progress checks (photo required), general posts, cheers, comments, pinned posts, and an announcement banner.
- **Tracker**: personal daily checklist (add or remove your own habits), water intake with a goal, a streak counted in tally marks, a 7-day view, backfilling up to 60 days, and a live crew board.
- **Admin**: member list (ban/unban, grant admin), delete or pin any post, announcement, invite code, and totals.

## Things to know
- **No password reset.** Usernames become hidden emails (`name@fitcrew-app.com`), so email recovery can't work. To reset someone's password: Supabase → Authentication → Users.
- **If signup says the email is invalid**, change `EMAIL_DOMAIN` in `js/config.js` to a domain you own.
- **Free-tier limits**: Supabase pauses free projects after about a week with no activity (you can resume it in the dashboard). Photos are shrunk in the browser before upload to make the 1 GB of storage last.
- **Photos are private**: only signed-in members can see them, via temporary links.
- **Customizing**: colors and fonts are at the top of `css/style.css`; the site name is in `js/config.js`.
