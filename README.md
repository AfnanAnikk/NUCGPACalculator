# NU CGPA Calculator

A Vercel-ready Next.js (App Router, TypeScript, Tailwind CSS) web application that fetches National University (NU) exam results directly from `result.nu.ac.bd`, computes credit-weighted CGPA on the 4.00 NU scale, and stores every looked-up student in Neon Postgres without duplicate rows.

## Features

- **Server-side NU Result Fetching (`POST /api/result`):** Posts form-urlencoded parameters to `http://result.nu.ac.bd/result_show.php`, parses student info and course grades with `cheerio`, computes credit-weighted CGPA, and returns clean HTTP errors (`400`, `404`, `422`, `502`).
- **Deduplicated Neon Postgres Storage:** Upserts results using `ON CONFLICT (roll, registration, exam_year) DO UPDATE` in `student_results`.
- **Protected CSV Export (`GET /api/export?key=<ADMIN_SECRET>`):** Exports all stored students ranked by `cgpa DESC, roll ASC` as `nu_collected_results.csv`.
- **Dark-mode Minimal Card UI:** Centered `#141416` card on `#0a0a0c` canvas with cyan header banner, 3-field form, loading feedback, scrollable course grade table, one-click PDF download & print stylesheet, and reset control.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment variables (see `.env.example`):

   ```bash
   cp .env.example .env.local
   ```

   Set `DATABASE_URL` (Neon Postgres connection string) and `ADMIN_SECRET`.

3. Apply the database schema (`schema.sql`) to your Neon database:

   ```bash
   psql "$DATABASE_URL" -f schema.sql
   ```

4. Run locally:

   ```bash
   npm run dev
   ```

## Vercel Deployment

1. Push this directory to GitHub and import into Vercel (or deploy via `vercel`).
2. Attach **Neon Postgres** from the Vercel Marketplace (sets `DATABASE_URL`).
3. Run `schema.sql` against the Neon database via the Neon SQL Editor or `psql`.
4. Add `ADMIN_SECRET` in Vercel Project Settings -> Environment Variables.
5. Export collected results anytime via:

   ```text
   GET https://<your-domain>/api/export?key=<ADMIN_SECRET>
   ```

## Cloudflare Tunnel Relay (If Vercel IPs Are Blocked by NU)

If `result.nu.ac.bd` drops connections from Vercel's cloud IPs, run the included zero-dependency Docker relay + Cloudflare Tunnel on your local machine (or any BD VPS):

```bash
cd relay
docker compose up -d --build
docker compose logs -f cloudflared
```

Copy the printed `https://....trycloudflare.com` URL, set `NU_RESULT_URL="https://<your-tunnel-url>/result_show.php"` in Vercel **Environment Variables**, and redeploy.
