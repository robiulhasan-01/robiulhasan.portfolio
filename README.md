# Robiul Hasan Rayhan — Developer Portfolio

A premium, terminal-inspired developer portfolio built with **HTML5, CSS3 and vanilla JavaScript (ES6+)**. No frameworks, no build step.

## Run it

1. Make sure both images exist at these exact paths (do not rename them):
   - `assets/robiul.png` — profile photo (hero + about)
   - `assets/templogo.png` — logo (navbar, footer, favicon)
2. Open `index.html` in a browser, or serve the folder:

```bash
cd portfolio
python3 -m http.server 8080
# then open http://localhost:8080
```

If an image is missing, the page shows a red dashed box naming the missing file (and logs a console warning). It never substitutes another image.

## Structure

```
portfolio/
├── index.html
├── css/
│   ├── style.css        # design tokens, components, animations
│   └── responsive.css   # breakpoints, mobile nav
├── js/
│   ├── main.js          # nav, active link, GitHub data, asset checks
│   └── animations.js    # loader, typing, scroll reveal, cursor
├── assets/
│   ├── robiul.png
│   └── templogo.png
└── README.md
```

## Features

- Sticky blurred navbar, smooth scroll, active-section indicator, accessible mobile menu
- Terminal-style hero with typing animation, profile photo frame and floating code cards
- About section with a code-editor panel
- Technology dashboard: five category cards, official Devicon icons, no fake percentages
- Six project cards (CSS Grid) with only verified links; others show "Coming Soon"
- GitHub section: live stats and top languages from the public GitHub API, contribution graph and streak images, graceful fallbacks
- Learning roadmap (no invented progress numbers)
- Contact section with social links only
- Loader, scroll reveal, optional desktop-only cursor, `prefers-reduced-motion` support
- SEO title/description, Open Graph tags, favicon, semantic HTML, focus states, skip link

## External services (need internet; nothing to configure)

| Service | Used for | Fallback |
|---|---|---|
| Google Fonts | Inter, JetBrains Mono | system fonts |
| jsDelivr / Devicon | technology icons | first-letter badge |
| GitHub REST API | stats, top languages | "—" and a note |
| ghchart.rshah.org | contribution graph | text message |
| streak-stats.demolab.com | contribution streak | text message |

## Things still to configure

- **Open Graph image:** `og:image` uses a relative path. Set an absolute URL (e.g. `https://yourdomain.com/assets/robiul.png`) after deploying so social previews work.
- **Contact form:** intentionally omitted. Message delivery would need a backend or an email service (EmailJS, Formspree, etc.).
- **Project links:** ImageHarvest, Webs Kids, AdGenius AI and PlayCity show "Coming Soon". Replace those spans in `index.html` with real links when ready.
- **GitHub API limit:** unauthenticated requests are rate-limited per IP; the fallback message appears if the limit is hit.

---

## Backend (Express + Supabase)

The site is now served by a small Express backend that also handles newsletter signups and stores them in Supabase.

```
backend/
├── src/{server,app,config,supabase,validate}.js
├── scripts/{check-supabase,lint}.js
├── test/app.test.js
├── .env.example      # copy to .env and fill in
└── package.json
supabase/migrations/20261128000000_create_newsletter_subscribers.sql
```

### Setup

1. **Create the tables** (once): open Supabase Dashboard -> SQL Editor for project `sdrfhlvdmrqnwiniyzdc` and run, in order:
   - `supabase/migrations/20261129000000_create_contact_messages.sql` (needed by the contact form)
   - `supabase/migrations/20261128000000_create_newsletter_subscribers.sql` (optional, only for the `/api/newsletter/subscribe` endpoint, which the page no longer uses)
2. **Add the publishable key:** Dashboard -> Project Settings -> API Keys -> copy the *Publishable key* (`sb_publishable_...`) into `backend/.env` as `SUPABASE_PUBLISHABLE_KEY=`. `SUPABASE_URL` is already set.
3. Install and run:

```bash
cd backend
npm install
npm run check:supabase   # honest PASS/FAIL connectivity + table + RLS check
npm start                # http://localhost:3000
```

Other commands: `npm run lint`, `npm test`, `npm run dev`.

### Security notes

- No secret / service-role key is used or needed. The backend uses the publishable key; Row Level Security allows the public role to **insert an email only**. It cannot read, update or delete subscribers. RLS is never disabled.
- `backend/.env` is git-ignored. Only `.env.example` (placeholders) is committed.
- The Express server serves only `index.html`, `css/`, `js/`, `assets/`. It never serves `backend/` or `.env`.
- Input is validated (type, length, format), bodies are capped at 2 KB, signups are rate-limited (5 per 15 min per IP), a honeypot field catches simple bots, and duplicate emails return the same response as new ones.
- Errors returned to the browser are generic. Logs contain error codes only, never keys or emails.
- The Content-Security-Policy in `backend/src/app.js` allow-lists the exact external hosts the page uses. If you add a new external script, font or image host, add it there.
- If you host the frontend separately from the backend, set `ALLOWED_ORIGINS` in `.env` and change `NEWSLETTER_ENDPOINT` in `js/main.js` to the full backend URL.

### Contact form

The contact section is a two-column grid: social channels on the left, a message form (email, subject, message) on the right. Messages are saved to `public.contact_messages` via `POST /api/contact`. Read them in Supabase Dashboard -> Table Editor. Email notifications are not set up.

### Admin panel (`/admin`)

Open `http://localhost:3000/admin` (not linked from the public site, marked `noindex`).

Features: login, message counts, All/Unread/Read tabs, search, message detail, mark read/unread, delete, "Reply by email", CSV export, mobile layout.

Setup (once):
1. Supabase Dashboard -> Authentication -> Users -> Add user -> Create new user (your email + a strong password, tick "Auto Confirm User").
2. Run `supabase/RUN-ADMIN-PANEL.sql` in the SQL Editor of the same project (change the email near the bottom if you used a different one). The last query should return your email.
3. Restart the server, open `/admin`, sign in.

Security: admins sign in with Supabase Auth; the backend acts as that user, and Row Level Security (`public.is_admin()`) allows only listed admins to read, update (`is_read` only) or delete messages. The public key still can only insert. No secret/service_role key is used. The session token lives in an HttpOnly, SameSite=Strict cookie (never readable by page JavaScript), state-changing calls need a custom header (CSRF), login is rate limited, message text is only rendered as text (no HTML injection), and CSV export neutralises spreadsheet formulas.

Sessions last about 1 hour (Supabase's default token lifetime); sign in again after that.


## Admin panel v2

Open `http://localhost:3000/admin` (run `cd backend && npm start`). The admin uses a same-origin cookie, so open it on the Express port, not on Live Server.

| Section | What it does |
| --- | --- |
| Overview | Counts, 30-day message chart, recent messages |
| Messages | Folders (Inbox, Unread, Starred, Archived, Spam, Trash), search, bulk actions, private notes, Reply button, CSV export. Trash is emptied after 30 days. Keyboard: `j`/`k` move, `s` star, `e` archive, `u` read/unread, `#` trash |
| Projects | Add, edit, reorder, hide or delete; shown in "Featured Projects" on the site |
| Skills | Same for the skill groups under "Technologies & Tools" |
| Newsletter | Subscriber list, search, delete, CSV export |
| Security | Change password, login activity |

**Database:** run `supabase/RUN-ADMIN-PANEL.sql` and then `supabase/RUN-ADMIN-PANEL-V2.sql` (both safe to re-run). V2 adds message folders/notes, the `projects`, `skills`, `newsletter_subscribers` and `admin_login_log` tables, and starter content copied from the original page.

**How the site uses it:** `js/main.js` asks `GET /api/projects` and `GET /api/skills` (only rows with `visible = true`). If the API is unreachable, the static HTML in `index.html` stays as a fallback.

**Notes**
- Only successful sign-ins, sign-outs and password changes are logged. Logging failed attempts would need a secret key; the login rate limiter covers brute force instead.
- The public site has no newsletter form at the moment, so the subscriber list stays empty until one is added.
- Run `cd backend && npm install && npm test` once on your machine. `test/validate.test.js` has no dependencies; `test/admin.test.js` needs the installed packages.
