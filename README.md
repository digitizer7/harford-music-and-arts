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

## Local Preview
```bash
python3 -m http.server 8080
```
Open `http://localhost:8080` in your browser.
