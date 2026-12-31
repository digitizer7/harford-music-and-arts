# Harford Music & Arts (HMAA) — 501(c)(3) Nonprofit Intro Site

Static introductory website for **Harford Music & Arts**, an active **501(c)(3) tax-exempt nonprofit organization (EIN: 43-2147444)** serving Bel Air & Harford County, Maryland.

## Overview
- **Nonprofit Mission Focus:** Highlights HMAA's active 501(c)(3) tax-exempt status (EIN `43-2147444`), donor-funded Scholarship Fund, tax-deductible giving impact levels (\$25–\$250+), Corporate Sponsorship tiers (\$50–\$500), and community story since Spring 2020.
- **Direct Live Links:** All registrations, Homeschool Thursdays, camps, choir & private lessons, flexible payment plans, live event tickets, Giving Center donations, sponsorship checkouts, newsletter signups, and official merch link directly to the active Wix Premium site at [harfordmusicandarts.com](https://www.harfordmusicandarts.com/).
- **Hosting:** Zero-build static HTML, CSS, and vanilla JavaScript deployed on **Cloudflare Pages**.

## Project Structure
- `index.html` — Main 501(c)(3) intro landing page
- `styles.css` — Responsive design system (deep midnight navy, royal blue, refined violet CTAs, lime-green accents on dark navy, crisp off-white surfaces)
- `main.js` — Accessible mobile navigation drawer toggle
- `assets/` — Transparent HMAA logo and official stage/program/event photography
- `_headers` — Security and caching headers for Cloudflare Pages

## Automatic Sync from `harfordmusicandarts.com`
- `scripts/sync-from-dotcom.mjs` fetches live upcoming shows & fundraisers from `/hmaaevents` (using Schema.org `Event` JSON-LD) and currently open plays, musicals, and clubs from `/classes`, then updates `data/live-feed.json` and `index.html`.
- `.github/workflows/sync-dotcom.yml` runs automatically every day at **6:00 AM EST / 7:00 AM EDT** (`11:00 UTC`) and can also be triggered on demand from the **Actions** tab (**Sync Plays & Shows from harfordmusicandarts.com → Run workflow**).
- Whenever new shows or plays are detected and committed to `main`, **Cloudflare Pages** automatically redeploys `https://harfordmusicandarts.org`.

## Local Preview & Manual Sync
```bash
node scripts/sync-from-dotcom.mjs
python3 -m http.server 8080
```
Open `http://localhost:8080` in your browser.
