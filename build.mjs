// Builds the bilingual site into dist/.
//
// Text comes from a Google Sheet when SHEET_ID is set (the GitHub Action sets it),
// otherwise from the CSV files in content/ (handy for working offline).
// No dependencies: needs Node 18 or newer.
//
//   node build.mjs                 build from content/*.csv
//   SHEET_ID=abc123 node build.mjs build from the Google Sheet

import { readFile, writeFile, mkdir, rm, cp } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";

const LANGS = ["en", "ja"];
const TABS = ["strings", "schedule", "people", "gallery", "logos", "partners"];
const OUT = "dist";
const BUILD_ID = Date.now().toString(36); // makes browsers fetch the new CSS after each build

const PAGES = [
  { id: "home", slug: "", nav: "nav.home" },
  { id: "schedule", slug: "schedule", nav: "nav.schedule" },
  { id: "team", slug: "team", nav: "nav.team" },
  { id: "sponsors", slug: "sponsors", nav: "nav.sponsors" },
  { id: "contact", slug: "contact", nav: "nav.contact" },
  { id: "register", slug: "register", nav: "nav.register" },
];

// ---------- loading ----------

function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  const keys = header.map((h) => h.trim());
  return body
    .filter((r) => r.some((v) => v.trim()))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

async function loadTab(tab) {
  const id = process.env.SHEET_ID;
  if (!id) return parseCSV(await readFile(join("content", `${tab}.csv`), "utf8"));
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`;
  const res = await fetch(url);
  const text = await res.text();
  // Fail loudly rather than publish an empty site: the last good deploy stays live.
  if (!res.ok || text.trimStart().startsWith("<")) {
    throw new Error(`Could not read the "${tab}" tab of the Sheet (HTTP ${res.status}). Is it shared as "Anyone with the link can view"?`);
  }
  return parseCSV(text);
}

// ---------- text helpers ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Inline formatting editors can use in a cell: **bold** and [link text](https://...)
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>');
}

// A blank line in a cell starts a new paragraph; a single line break stays a line break.
const paragraphs = (s) =>
  s.split(/\n\s*\n/).map((p) => `<p>${inline(p).replace(/\n/g, "<br>")}</p>`).join("\n");

// ---------- report on missing / unchecked text ----------

const report = { missing: new Set(), fallback: new Set(), unchecked: new Set() };

function makeT(strings, lang) {
  const byKey = new Map(strings.map((r) => [r.key, r]));
  for (const r of strings) if (r.status !== "checked") report.unchecked.add(r.key);
  return (key) => {
    const row = byKey.get(key);
    if (!row) { report.missing.add(key); return `[${key}]`; }
    if (row[lang]) return row[lang];
    if (lang !== "en" && row.en) report.fallback.add(key); // shows English until translated
    return row.en || "";
  };
}

// Picks the column for this language, falling back to English (e.g. title_ja → title_en).
const pick = (row, field, lang) => row[`${field}_${lang}`] || row[`${field}_en`] || "";

// An image cell may hold a full https:// link or a path inside this repo, e.g. assets/photos/hero.jpg
function imgSrc(value, root) {
  if (!value) return "";
  if (/^https?:\/\//.test(value)) return value;
  return root + value.replace(/^\/+/, "");
}

// ---------- page templates ----------

function layout({ lang, page, t, root, body, data }) {
  const other = lang === "en" ? "ja" : "en";
  const here = page.slug ? `${page.slug}/` : "";
  const title = page.id === "home" ? t("site.name") : `${t(page.nav)} | ${t("site.name")}`;
  const link = (p) => `${root}${lang}/${p.slug ? p.slug + "/" : ""}`;
  const nav = PAGES.filter((p) => p.id !== "register")
    .map((p) => `<a href="${link(p)}"${p.id === page.id ? ' aria-current="page"' : ""}>${esc(t(p.nav))}</a>`)
    .join("");
  const register = PAGES.find((p) => p.id === "register");
  const langSwitch = lang === "en"
    ? `<span aria-current="true">EN</span><a href="${root}ja/${here}" hreflang="ja" lang="ja">日本語</a>`
    : `<a href="${root}en/${here}" hreflang="en" lang="en">EN</a><span aria-current="true">日本語</span>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(t("home.hero.lead"))}">
<link rel="alternate" hreflang="${other}" href="${root}${other}/${here}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${root}assets/style.css?v=${BUILD_ID}">
</head>
<body>
<a class="skip" href="#content">${esc(t("a11y.skip"))}</a>
<header class="site-header">
  <div class="wrap header-inner">
    <div class="brand-wrap">
      ${emblems(data, lang, root)}
      <a class="brand" href="${root}${lang}/" aria-label="${esc(t("site.name"))}">${mark(t("brand.header") || t("brand.line1"))}</a>
    </div>
    <nav class="nav" aria-label="Main">${nav}</nav>
    <div class="header-tools">
      <p class="lang">${langSwitch}</p>
      <a class="button primary small" href="${link(register)}"${page.id === "register" ? ' aria-current="page"' : ""}>${esc(t(register.nav))}</a>
    </div>
  </div>
</header>
<main id="content">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <div class="footer-top">
      <div>
        <p class="footer-brand">${t("brand.edition") ? `<span>${esc(t("brand.edition"))}</span> ` : ""}${mark(t("brand.line1"))} <span>${esc(t("brand.line2"))}</span></p>
        <p class="footer-note">${inline(t("footer.text"))}</p>
      </div>
      <nav class="footer-nav" aria-label="Footer">${PAGES.map((p) => `<a href="${link(p)}">${esc(t(p.nav))}</a>`).join("")}</nav>
      <div>
        <p class="footer-label">${esc(t("contact.title"))}</p>
        ${contacts(t).map((c) => `<p class="footer-email"><span>${esc(c.label)}</span> <a href="mailto:${esc(c.email)}">${esc(c.email).replace(/@(.*)$/, '@<wbr><span class="nowrap">$1</span>')}</a></p>`).join("")}
      </div>
    </div>
    <div class="footer-legal">
      <p>${esc(t("site.edition"))}</p>
    </div>
  </div>
</footer>
</body>
</html>
`;
}

// The brand's one graphic device: the mark between the two names (/ in English, ・ in Japanese), in the accent color.
const mark = (s) => esc(s).replace(/[\/・]/, (c) => `<span class="slash">${c}</span>`);

// Institution emblems shown at the left of the header (from the logos tab).
function emblems(data, lang, root) {
  const items = data.logos
    .filter((l) => l.image)
    .map((l) => `<li><img src="${esc(imgSrc(l.image, root))}" alt="${esc(pick(l, "name", lang))}" title="${esc(pick(l, "name", lang))}"></li>`)
    .join("");
  return items ? `<ul class="emblems">${items}</ul>` : "";
}

// Title area used on every page except home.
const pageHead = (t, lang, root, title, lead = "") => `
<section class="page-head">
  <div class="wrap">
    <h1>${esc(title)}</h1>
    ${lead ? `<div class="lead">${paragraphs(lead)}</div>` : ""}
  </div>
</section>`;

// Dates, location and venue as a definition list; rows with an empty value are left out.
function details(t) {
  const row = (label, value) => (value ? `<div><dt>${esc(t(label))}</dt><dd>${esc(value)}</dd></div>` : "");
  return `<dl class="details">${row("event.dates.label", t("event.dates"))}${row("event.venue.label", t("event.venue"))}${row("event.main.label", t("event.main"))}</dl>`;
}

// Main column plus the details card on the right, as on most inner pages.
function withAside({ t, lang, root, main, showRegister = true }) {
  return `
<section class="section">
  <div class="wrap with-aside">
    <div class="main">${main}</div>
    <aside class="card aside">
      ${details(t)}
      ${showRegister ? `<a class="button primary block" href="${root}${lang}/register/">${esc(t("home.cta.register"))}</a>` : ""}
    </aside>
  </div>
</section>`;
}

// Contact addresses: one per region; leave an email cell empty to hide that line.
function contacts(t) {
  return ["usa", "japan"]
    .map((k) => ({ label: t(`contact.${k}.label`), email: t(`contact.${k}.email`) }))
    .filter((c) => c.email);
}

// A logo cell counts only if it is an https link or a file that exists in the repo,
// so a row whose logo has not been added yet never shows a broken image.
const hasLogo = (r) => !!r.logo && (/^https:\/\//.test(r.logo) || existsSync(r.logo));

// Partners (partners tab): one row per partner, logo beside its description, as on the 2026 site.
function partnerList(rows, group, title, lang, root) {
  const list = rows.filter((r) => r.group === group && pick(r, "name", lang));
  if (!list.length) return "";
  const items = list.map((r) => {
    const name = pick(r, "name", lang);
    const mark = hasLogo(r)
      ? `<img src="${esc(imgSrc(r.logo, root))}" alt="${esc(name)}" loading="lazy">`
      : `<span class="partner-name">${esc(name)}</span>`;
    const logo = /^https:\/\//.test(r.url) ? `<a href="${esc(r.url)}">${mark}</a>` : mark;
    return `<li><div class="partner-logo">${logo}</div><div class="partner-text">${paragraphs(pick(r, "note", lang))}</div></li>`;
  }).join("");
  return `<h2>${esc(title)}</h2><ul class="partners">${items}</ul>`;
}

// Sponsor logos (partners tab rows with a logo file); the name is the alt text.
function logoWall(rows, group, title, lang, root) {
  const list = rows.filter((r) => r.group === group && hasLogo(r));
  if (!list.length) return "";
  const items = list.map((r) => {
    const img = `<img src="${esc(imgSrc(r.logo, root))}" alt="${esc(pick(r, "name", lang))}" loading="lazy">`;
    return `<li>${/^https:\/\//.test(r.url) ? `<a href="${esc(r.url)}">${img}</a>` : img}</li>`;
  }).join("");
  return `<h2>${esc(title)}</h2><ul class="logo-wall">${items}</ul>`;
}

// "View bio" toggle under a person; shown only when that person has a bio.
// Built on <details>, so it opens with a click, Enter or Space and works without JavaScript.
function bioToggle(p, lang, t) {
  const bio = pick(p, "bio", lang);
  if (!bio) return "";
  return `<details class="bio"><summary><span class="bio-show">${esc(t("team.bio.show"))}</span><span class="bio-hide">${esc(t("team.bio.hide"))}</span></summary><div class="bio-text">${paragraphs(bio)}</div></details>`;
}

function personCards(people, lang, root, t) {
  return `<ul class="people">${people
    .map((p) => `
    <li class="person">
      ${p.photo_url ? `<img src="${esc(imgSrc(p.photo_url, root))}" alt="" loading="lazy">` : `<span class="photo-empty" aria-hidden="true"></span>`}
      <div>
        <p class="person-name">${esc(pick(p, "name", lang))}</p>
        ${pick(p, "role", lang) ? `<p class="person-role">${esc(pick(p, "role", lang))}</p>` : ""}
        <p class="person-aff">${esc(pick(p, "affiliation", lang))}</p>
        ${t ? bioToggle(p, lang, t) : ""}
      </div>
    </li>`)
    .join("")}</ul>`;
}

const renderers = {
  home({ t, lang, root, data }) {
    const src = (k) => imgSrc(t(`home.${k}.image`), root);
    const tile = (k, cls = "") => `
      <article class="tile ${cls}">
        <div class="tile-text">
          <h3>${esc(t(`home.${k}.title`))}</h3>
          ${paragraphs(t(`home.${k}.body`))}
        </div>
        ${src(k) ? `<img src="${esc(src(k))}" alt="" loading="lazy">` : ""}
      </article>`;
    const photos = data.gallery.filter((g) => g.image);
    const slides = photos
      .map((g, i) => `
        <figure class="slide" role="group" aria-roledescription="${esc(t("gallery.slide"))}" aria-label="${i + 1} / ${photos.length}">
          <img src="${esc(imgSrc(g.image, root))}" alt="${esc(pick(g, "alt", lang))}"${i ? ' loading="lazy"' : ""}>
        </figure>`)
      .join("");
    const dots = photos
      .map((g, i) => `<button type="button" aria-label="${esc(t("gallery.goto"))} ${i + 1}"${i ? "" : ' aria-current="true"'}></button>`)
      .join("");
    const gallery = photos.length ? `
    <div class="carousel" data-carousel aria-roledescription="${esc(t("gallery.carousel"))}" aria-label="${esc(t("home.gallery.title"))}">
      <div class="carousel-track" tabindex="0" aria-label="${esc(t("home.gallery.title"))}">${slides}
      </div>
      <div class="carousel-controls">
        <div class="carousel-dots">${dots}</div>
        <div class="carousel-buttons">
          <button type="button" class="carousel-prev" aria-label="${esc(t("gallery.prev"))}"><span aria-hidden="true">‹</span></button>
          <button type="button" class="carousel-next" aria-label="${esc(t("gallery.next"))}"><span aria-hidden="true">›</span></button>
        </div>
      </div>
    </div>
    <script src="${root}assets/carousel.js?v=${BUILD_ID}" defer></script>` : "";
    const keynotes = data.people.filter((p) => p.group === "keynote");
    const photo = imgSrc(t("home.hero.image"), root);
    return `
<section class="hero">
  ${photo ? `<img class="hero-bg" src="${esc(photo)}" alt="${esc(t("home.hero.image_alt"))}">` : ""}
  <div class="wrap hero-content">
    <h1>${t("brand.edition") ? `<span class="h1-pre">${esc(t("brand.edition"))}</span> ` : ""}<span class="h1-main">${mark(t("brand.line1"))}</span><span class="h1-sub">${esc(t("brand.line2"))}</span></h1>
    <p class="theme">${esc(t("home.hero.title"))}</p>
    <div class="panel">
      <div class="panel-details">${details(t)}</div>
      <div class="panel-actions">
        <a class="button primary" href="${root}${lang}/register/">${esc(t("home.cta.register"))}</a>
        <a class="button" href="${root}${lang}/schedule/">${esc(t("home.cta.schedule"))}</a>
      </div>
    </div>
  </div>
</section>
<section class="section statement-block">
  <div class="wrap narrow">
    <p class="statement">${inline(t("home.hero.lead"))}</p>
  </div>
</section>
<section class="section alt">
  <div class="wrap">
    <h2 class="section-title">${esc(t("home.highlights.title"))}</h2>
    <div class="tiles">${tile("keynote", "wide")}${tile("career")}${tile("talks")}</div>
  </div>
</section>
<section class="section speakers">
  <div class="wrap narrow">
    <h2 class="section-title">${esc(t("home.speakers.title"))}</h2>
    ${keynotes.length ? personCards(keynotes, lang, root) : `<p class="center muted">${esc(t("home.speakers.tba"))}</p>`}
  </div>
</section>${gallery ? `
<section class="section alt">
  <div class="wrap">
    <h2 class="section-title">${esc(t("home.gallery.title"))}</h2>
    ${gallery}
    <div class="previous">${paragraphs(t("home.previous"))}</div>
  </div>
</section>` : ""}
<section class="section closing">
  <div class="wrap narrow">
    <h2>${esc(t("home.closing.title"))}</h2>
    <p class="closing-facts">${esc(t("event.dates"))}<br>${esc(t("event.main"))}, ${esc(t("event.venue"))}</p>
    <a class="button primary" href="${root}${lang}/register/">${esc(t("home.cta.register"))}</a>
  </div>
</section>`;
  },

  schedule({ t, lang, root, data }) {
    const days = [];
    for (const row of data.schedule) {
      const day = pick(row, "day", lang);
      let group = days.find((d) => d.day === day);
      if (!group) days.push((group = { day, rows: [] }));
      group.rows.push(row);
    }
    const tables = days
      .map((d) => `
    <section class="card day">
      <h2>${esc(d.day)}</h2>
      <table class="schedule">
        <thead><tr><th scope="col">${esc(t("schedule.col.time"))}</th><th scope="col">${esc(t("schedule.col.session"))}</th><th scope="col">${esc(t("schedule.col.place"))}</th></tr></thead>
        <tbody>${d.rows
          .map((r) => `
          <tr>
            <td class="time">${esc(r.time)}</td>
            <td><span class="session">${esc(pick(r, "title", lang))}</span>${pick(r, "detail", lang) ? `<span class="detail">${esc(pick(r, "detail", lang))}</span>` : ""}</td>
            <td class="place">${esc(pick(r, "place", lang))}</td>
          </tr>`)
          .join("")}
        </tbody>
      </table>
    </section>`)
      .join("");
    const query = t("schedule.map.query");
    const map = query ? `
      <section class="venue-map" aria-labelledby="map-title">
        <h2 id="map-title">${esc(t("schedule.map.title"))}</h2>
        <p class="venue-address"><strong>${esc(t("schedule.map.place"))}</strong><br>${esc(t("schedule.map.address"))}</p>
        <div class="map-frame"><iframe title="${esc(t("schedule.map.place"))}" src="https://www.google.com/maps?q=${encodeURIComponent(query)}&amp;hl=${lang}&amp;output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>
        <p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(query)}">${esc(t("schedule.map.open"))}</a></p>
      </section>` : "";
    const main = (days.length ? tables : `<div class="card prose tba">${paragraphs(t("schedule.tba"))}</div>`) + map;
    return `${pageHead(t, lang, root, t("schedule.title"), days.length ? t("schedule.intro") : "")}${withAside({ t, lang, root, main })}`;
  },

  team({ t, lang, root, data }) {
    const chairs = data.people.filter((p) => p.group === "chair");
    const organizers = data.people.filter((p) => p.group === "organizer");
    const chairCards = chairs.length ? `<ul class="chairs">${chairs.map((p) => `
      <li class="chair">
        ${p.photo_url ? `<img src="${esc(imgSrc(p.photo_url, root))}" alt="" loading="lazy">` : `<span class="photo-empty" aria-hidden="true"></span>`}
        <p class="person-name">${esc(pick(p, "name", lang))}</p>
        ${pick(p, "role", lang) ? `<p class="person-role">${esc(pick(p, "role", lang))}</p>` : ""}
        ${pick(p, "affiliation", lang) ? `<p class="person-aff">${esc(pick(p, "affiliation", lang))}</p>` : ""}
        ${bioToggle(p, lang, t)}
      </li>`).join("")}</ul>` : "";
    const photo = imgSrc(t("team.image"), root);
    const main = `
      <div class="prose">${paragraphs(t("team.body"))}</div>
      ${photo ? `<figure class="about-photo"><img src="${esc(photo)}" alt="" loading="lazy"></figure>` : ""}
      <h2>${esc(t("team.organizers.title"))}</h2>
      ${chairCards}${organizers.length ? personCards(organizers, lang, root, t) : chairs.length ? "" : `<p class="muted">${esc(t("team.organizers.tba"))}</p>`}
`;
    return `${pageHead(t, lang, root, t("team.title"))}${withAside({ t, lang, root, main })}`;
  },

  sponsors({ t, lang, root, data }) {
    const main = `
      ${t("sponsors.intro") ? `<div class="prose">${paragraphs(t("sponsors.intro"))}</div>` : ""}
      ${partnerList(data.partners, "nonprofit", t("sponsors.nonprofit.title"), lang, root)}
      ${logoWall(data.partners, "industry", t("sponsors.industry.title"), lang, root)}
      <section class="sponsor-cta" aria-labelledby="sponsor-cta-title">
        <h2 id="sponsor-cta-title">${esc(t("sponsors.cta.title"))}</h2>
        ${paragraphs(t("sponsors.cta.body"))}
        <a class="button primary" href="${root}${lang}/contact/">${esc(t("sponsors.cta.button"))}</a>
      </section>`;
    return `${pageHead(t, lang, root, t("sponsors.title"))}${withAside({ t, lang, root, main })}`;
  },

  contact({ t, lang, root }) {
    const list = contacts(t).map((c) => `<div><dt>${esc(c.label)}</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd></div>`).join("");
    const main = `<div class="card prose">${paragraphs(t("contact.body"))}<dl class="contacts">${list}</dl></div>`;
    return `${pageHead(t, lang, root, t("contact.title"))}${withAside({ t, lang, root, main })}`;
  },

  register({ t, lang, root }) {
    const url = t("register.form_url");
    const action = /^https?:\/\//.test(url)
      ? `<p><a class="button primary" href="${esc(url)}" target="_blank" rel="noopener">${esc(t("register.button"))} ↗</a></p>`
      : `<p class="notice">${esc(t("register.closed"))}</p>`;
    const main = `<div class="card prose">${paragraphs(t("register.body"))}${action}</div>`;
    return `${pageHead(t, lang, root, t("register.title"))}${withAside({ t, lang, root, main, showRegister: false })}`;
  },
};


// Root page: sends visitors to /ja/ or /en/ based on their browser language.
const rootIndex = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boston/U-Tokyo Graduate Symposium</title>
<script>
  var ja = (navigator.languages || [navigator.language]).some(function (l) { return /^ja/i.test(l); });
  location.replace(ja ? "ja/" : "en/");
</script>
</head>
<body>
<p><a href="en/">English</a> / <a href="ja/" lang="ja">日本語</a></p>
</body>
</html>
`;

// ---------- build ----------

const data = Object.fromEntries(await Promise.all(TABS.map(async (tab) => [tab, await loadTab(tab)])));

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("assets", join(OUT, "assets"), { recursive: true });
await writeFile(join(OUT, "index.html"), rootIndex);
await writeFile(join(OUT, ".nojekyll"), "");

for (const lang of LANGS) {
  const t = makeT(data.strings, lang);
  for (const page of PAGES) {
    const dir = join(OUT, lang, page.slug);
    const root = "../".repeat(page.slug ? 2 : 1);
    await mkdir(dir, { recursive: true });
    const body = renderers[page.id]({ t, lang, root, data });
    await writeFile(join(dir, "index.html"), layout({ lang, page, t, root, body, data }));
  }
}

console.log(`Built ${LANGS.length * PAGES.length} pages from ${process.env.SHEET_ID ? "the Google Sheet" : "content/*.csv"} into ${OUT}/`);
const list = (label, set) => set.size && console.log(`\n${label} (${set.size}):\n  ${[...set].join("\n  ")}`);
list("⚠ Keys used by the site but missing from the strings tab", report.missing);
list("Not yet translated into Japanese (showing English)", report.fallback);
list("Not yet marked 'checked'", report.unchecked);
const edited = Object.entries(data).flatMap(([tab, rows]) =>
  rows.map((r, i) => (/^edited-(en|ja)$/.test(r.status) ? `${tab}: ${r.key || `row ${i + 1}`} (${r.status === "edited-en" ? "English changed, update Japanese" : "Japanese changed, update English"})` : "")).filter(Boolean));
list("Edited in edit mode, other language needs updating", new Set(edited));
