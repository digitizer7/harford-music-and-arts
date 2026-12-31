#!/usr/bin/env node
/**
 * Syncs live upcoming shows/fundraisers (/hmaaevents) and currently open
 * plays, musicals & clubs (/classes) from https://www.harfordmusicandarts.com
 * into data/live-feed.json and index.html.
 *
 * Zero external dependencies — runs on Node 20+ locally or via GitHub Actions.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = 'https://www.harfordmusicandarts.com';
const TIME_ZONE = 'America/New_York';

function decodeHtml(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'HMAA-Nonprofit-Site-Sync/1.0 (+https://harfordmusicandarts.org)',
      accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

function extractMeta(html, attr, key) {
  const re = new RegExp(
    `<meta[^>]*${attr}=["']${key}["'][^>]*content=["']([^"']*)["'][^>]*>|<meta[^>]*content=["']([^"']*)["'][^>]*${attr}=["']${key}["'][^>]*>`,
    'i'
  );
  const m = html.match(re);
  return m ? decodeHtml((m[1] || m[2] || '').trim()) : '';
}

function extractEventJsonLd(html) {
  const matches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1]);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && (item['@type'] === 'Event' || (Array.isArray(item['@type']) && item['@type'].includes('Event')))) {
          return item;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function normalizeShowTitle(title) {
  return title
    .replace(/\s*[-–—]\s*(Friday|Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday)(\s+(Morning|Matinee|Afternoon|Evening|Night))?$/i, '')
    .replace(/\s*[-–—]\s*(Matinee|Evening|Night|Show\s*\d+)$/i, '')
    .trim();
}

function formatDatePart(iso, opts) {
  return new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, ...opts }).format(new Date(iso));
}

function formatEventSchedule(group) {
  const sorted = [...group.occurrences].sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const firstMonthDay = formatDatePart(first.startDate, { month: 'short', day: 'numeric' });
  const firstYear = formatDatePart(first.startDate, { year: 'numeric' });
  const lastMonthDay = formatDatePart(last.startDate, { month: 'short', day: 'numeric' });
  const lastDay = formatDatePart(last.startDate, { day: 'numeric' });
  const firstMonth = formatDatePart(first.startDate, { month: 'short' });
  const lastMonth = formatDatePart(last.startDate, { month: 'short' });

  const isFundraiser = /fundraiser/i.test(group.title);

  if (sorted.length === 1) {
    const time = formatDatePart(first.startDate, { hour: 'numeric', minute: '2-digit' });
    return `${firstMonthDay}, ${firstYear} · ${time}${isFundraiser ? ' · Fundraiser' : ''}`;
  }

  if (firstMonthDay === lastMonthDay) {
    const times = sorted.map((o) => formatDatePart(o.startDate, { hour: 'numeric', minute: '2-digit' }));
    return `${firstMonthDay}, ${firstYear} · ${times.join(' & ')}`;
  }

  const range =
    firstMonth === lastMonth
      ? `${firstMonthDay}–${lastDay}, ${firstYear}`
      : `${firstMonthDay} – ${lastMonthDay}, ${firstYear}`;
  return `${range} · ${sorted.length} Performances`;
}

function extractAudienceBadge(raw = '') {
  const text = raw.replace(/\*{2,}[^*]+\*{2,}/g, ' ').replace(/\s+/g, ' ');
  const hsK = text.match(/homeschool\s+kindergarten\s*[-–—]\s*(\d+)(?:st|nd|rd|th)?\s*graders?/i);
  if (hsK) return `Homeschool K–${hsK[1]}`;
  const grades = text.match(/grades?\s*(\d+|K)\s*[-–—]\s*(\d+)/i);
  if (grades) return `Grades ${grades[1].toUpperCase()}–${grades[2]}`;
  const ordinal = text.match(/(\d+)(?:st|nd|rd|th)\s*[-–—]\s*(\d+)(?:st|nd|rd|th)\s*graders?/i);
  if (ordinal) return `Grades ${ordinal[1]}–${ordinal[2]}`;
  if (/middle\s+(?:or|and|&)\s+high\s+school/i.test(text)) return 'Middle & High School';
  return 'Now Enrolling';
}

function cleanClassDescription(raw = '') {
  // Split into paragraphs, removing Wix ***HEADING*** markers and boilerplate
  const paragraphs = raw
    .split(/\r?\n\s*\r?\n/)
    .map((p) =>
      p
        .replace(/\*{2,}[^*]+\*{2,}/g, '')
        .replace(/^who\s+is\s+this\s+for\?\s*/i, '')
        .replace(/,\s*NO EXCEPTIONS(?:\s+AT\s+ALL)?/gi, '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\.{2,}/g, '.')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(
      (p) =>
        p &&
        !/^(faqs?:|payment plans|full refund|harford music and arts has|\*please add|rehearsals?:|show week|class begins|dress rehearsal|this class needs)/i.test(
          p
        )
    );

  if (!paragraphs.length) {
    return 'Open for registration on harfordmusicandarts.com.';
  }

  // Gather complete sentences from the first 2 meaningful paragraphs
  const candidateSentences = [];
  for (const p of paragraphs.slice(0, 2)) {
    const withPeriod = /[.!?]$/.test(p) ? p : `${p}.`;
    const parts = withPeriod.match(/[^.!?]+[.!?]+/g) || [withPeriod];
    for (const part of parts) {
      const s = part.trim();
      if (s) {
        candidateSentences.push(s);
      }
    }
  }

  if (!candidateSentences.length) {
    return 'Open for registration on harfordmusicandarts.com.';
  }

  // Assemble complete sentences that fit cleanly without mid-sentence truncation
  let out = candidateSentences[0];
  for (let i = 1; i < candidateSentences.length; i++) {
    const next = `${out} ${candidateSentences[i]}`;
    if (next.length <= 165) {
      out = next;
    } else {
      break;
    }
  }

  // If even a single sentence is extraordinarily long, gently trim cleanly
  if (out.length > 175) {
    out = `${out.slice(0, 170).replace(/\s+\S*$/, '').replace(/[.,;:\-–—]+$/, '')}…`;
  }
  return out;
}

async function syncEvents() {
  const listHtml = await fetchText(`${BASE_URL}/hmaaevents`);
  const urls = [
    ...new Set(
      [...listHtml.matchAll(/https:\/\/www\.harfordmusicandarts\.com\/event-details-registration\/[a-z0-9-]+/gi)].map(
        (m) => m[0]
      )
    ),
  ];

  const nowCutoff = Date.now() - 6 * 60 * 60 * 1000;
  const rawEvents = [];

  for (const url of urls) {
    try {
      const html = await fetchText(url);
      const ld = extractEventJsonLd(html);
      if (!ld || !ld.name || !ld.startDate) continue;
      if (/EventCancelled/i.test(ld.eventStatus || '')) continue;

      const endMs = new Date(ld.endDate || ld.startDate).getTime();
      if (Number.isNaN(endMs) || endMs < nowCutoff) continue;

      const ogDesc = extractMeta(html, 'property', 'og:description') || extractMeta(html, 'name', 'description');
      const imgUrl =
        (typeof ld.image === 'string' ? ld.image : ld.image?.url) || extractMeta(html, 'property', 'og:image') || '';

      rawEvents.push({
        rawTitle: decodeHtml(ld.name),
        baseTitle: normalizeShowTitle(decodeHtml(ld.name)),
        startDate: ld.startDate,
        endDate: ld.endDate || ld.startDate,
        venue: decodeHtml(ld.location?.name || 'Harford County, MD'),
        description: decodeHtml(ld.description || ogDesc || '').replace(/\s+/g, ' ').trim(),
        image: imgUrl,
        url,
      });
    } catch (err) {
      console.warn(`Skipping event ${url}: ${err.message}`);
    }
  }

  // Group multiple showtimes of the same production into one clean card
  const grouped = new Map();
  for (const ev of rawEvents) {
    const key = ev.baseTitle.toLowerCase();
    if (!grouped.has(key)) {
      grouped.set(key, {
        title: ev.baseTitle,
        venue: ev.venue,
        description: ev.description,
        image: ev.image,
        occurrences: [],
      });
    }
    const entry = grouped.get(key);
    entry.occurrences.push({ startDate: ev.startDate, endDate: ev.endDate, url: ev.url });
    if (!entry.description && ev.description) entry.description = ev.description;
    if (!entry.image && ev.image) entry.image = ev.image;
  }

  const shows = [...grouped.values()]
    .map((g) => {
      g.occurrences.sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
      const isFundraiser = /fundraiser/i.test(g.title);
      const fallbackDesc = isFundraiser
        ? `Live community fundraiser at ${g.venue} supporting Harford Music & Arts 501(c)(3) youth programs and scholarships.`
        : `Live performance at ${g.venue}. Reserve your seats online through harfordmusicandarts.com.`;
      const desc = g.description
        ? g.description.length > 155
          ? `${g.description.slice(0, 152).replace(/\s+\S*$/, '')}…`
          : g.description
        : fallbackDesc;

      return {
        title: g.title,
        schedule: formatEventSchedule(g),
        firstStartDate: g.occurrences[0].startDate,
        venue: g.venue,
        description: desc,
        image: g.image,
        // Multi-showtime runs link to /hmaaevents so visitors can pick any showtime; single show links directly
        url: g.occurrences.length > 1 ? `${BASE_URL}/hmaaevents` : g.occurrences[0].url,
        showtimesCount: g.occurrences.length,
      };
    })
    .sort((a, b) => new Date(a.firstStartDate) - new Date(b.firstStartDate))
    .slice(0, 6);

  return shows;
}

async function syncEnrollments() {
  const clsHtml = await fetchText(`${BASE_URL}/classes`);
  const urls = [
    ...new Set(
      [...clsHtml.matchAll(/https:\/\/www\.harfordmusicandarts\.com\/service-page\/[a-z0-9-]+/gi)].map((m) => m[0])
    ),
  ];

  const enrollments = [];
  for (const url of urls.slice(0, 8)) {
    try {
      const html = await fetchText(url);
      const rawTitle = extractMeta(html, 'property', 'og:title');
      const title = rawTitle.replace(/\s*\|\s*Harford Music\s*&\s*Arts$/i, '').trim();
      if (!title) continue;

      const rawDesc = extractMeta(html, 'property', 'og:description') || extractMeta(html, 'name', 'description');
      const image = extractMeta(html, 'property', 'og:image');

      enrollments.push({
        title,
        badge: extractAudienceBadge(rawDesc),
        description: cleanClassDescription(rawDesc),
        image,
        url,
      });
    } catch (err) {
      console.warn(`Skipping class ${url}: ${err.message}`);
    }
  }

  return enrollments;
}

function renderEventsHtml(shows) {
  if (!shows.length) {
    return `        <div class="empty-sync-card">
          <h3>New Season Performances Coming Soon</h3>
          <p>Check our live box office on harfordmusicandarts.com for newly announced shows, fundraisers, and audition dates.</p>
          <a class="btn btn-primary" href="${BASE_URL}/hmaaevents" target="_blank" rel="noopener noreferrer">Visit Live Box Office</a>
        </div>`;
  }

  const cards = shows
    .map((s) => {
      const imgTag = s.image
        ? `              <img src="${escapeHtml(s.image)}" alt="${escapeHtml(s.title)}" width="640" height="360" loading="lazy" />`
        : `              <img src="assets/hero-choir.jpg" alt="${escapeHtml(s.title)}" width="640" height="360" loading="lazy" />`;
      const btnLabel = s.showtimesCount > 1 ? 'View Showtimes &amp; Tickets' : 'Event Details &amp; Tickets';
      return `          <article class="content-card">
            <div class="card-media card-media-wide">
${imgTag}
            </div>
            <div class="card-body">
              <p class="event-date">${escapeHtml(s.schedule)}</p>
              <h3>${escapeHtml(s.title)}</h3>
              <p>${escapeHtml(s.description)}</p>
              <a class="btn btn-primary btn-full" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${btnLabel}</a>
            </div>
          </article>`;
    })
    .join('\n\n');

  return `        <div class="events-grid">\n${cards}\n        </div>`;
}

function renderEnrollmentsHtml(enrollments) {
  if (!enrollments.length) {
    return '';
  }

  const items = enrollments
    .map((c) => {
      const imgHtml = c.image
        ? `            <div class="enroll-thumb"><img src="${escapeHtml(c.image)}" alt="${escapeHtml(c.title)}" width="256" height="160" loading="lazy" /></div>\n`
        : '';
      const badgeLabel = c.badge && c.badge !== 'Now Enrolling' ? `${c.badge} · Now Enrolling` : 'Now Enrolling';
      return `          <a class="enroll-card" href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">
${imgHtml}            <div class="enroll-copy">
              <span class="enroll-badge">${escapeHtml(badgeLabel)}</span>
              <h4>${escapeHtml(c.title)}</h4>
              <p>${escapeHtml(c.description)}</p>
              <span class="enroll-cta">View Details &amp; Register &rarr;</span>
            </div>
          </a>`;
    })
    .join('\n');

  return `        <div class="enrolling-panel">
          <div class="enrolling-head">
            <div>
              <p class="eyebrow eyebrow-blue">Now Open on harfordmusicandarts.com</p>
              <h3>Currently Open Plays, Musicals &amp; Clubs</h3>
            </div>
            <a class="btn btn-secondary btn-sm" href="${BASE_URL}/classes" target="_blank" rel="noopener noreferrer">View All Open Classes</a>
          </div>
          <div class="enrolling-grid">
${items}
          </div>
        </div>`;
}

function replaceBlock(html, markerName, content) {
  const start = `<!-- AUTO-SYNC:${markerName}:START -->`;
  const end = `<!-- AUTO-SYNC:${markerName}:END -->`;
  const re = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!re.test(html)) {
    throw new Error(`Missing marker ${start} ... ${end} in index.html`);
  }
  return html.replace(re, `${start}\n${content}\n        ${end}`);
}

async function main() {
  console.log('Syncing live shows and open plays from harfordmusicandarts.com...');
  const [shows, enrollments] = await Promise.all([syncEvents(), syncEnrollments()]);
  console.log(`Found ${shows.length} upcoming show(s) and ${enrollments.length} open class/play listing(s).`);

  if (!shows.length && !enrollments.length) {
    console.warn('Both feeds returned empty — aborting write to preserve existing content.');
    process.exit(0);
  }

  const dataDir = path.join(ROOT, 'data');
  await fs.mkdir(dataDir, { recursive: true });
  const payload = {
    source: BASE_URL,
    shows,
    enrollments,
  };
  await fs.writeFile(path.join(dataDir, 'live-feed.json'), JSON.stringify(payload, null, 2) + '\n', 'utf8');

  const indexPath = path.join(ROOT, 'index.html');
  let html = await fs.readFile(indexPath, 'utf8');
  html = replaceBlock(html, 'EVENTS', renderEventsHtml(shows));
  html = replaceBlock(html, 'ENROLLMENTS', renderEnrollmentsHtml(enrollments));
  await fs.writeFile(indexPath, html, 'utf8');

  console.log('Updated data/live-feed.json and index.html successfully.');
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
