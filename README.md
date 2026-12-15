# Boston/U-Tokyo Graduate Symposium website

A two-language (English / 日本語) static site on GitHub Pages. **All text lives in a Google Sheet**, so translators and organizers edit a spreadsheet, never code. The site rebuilds from the Sheet every 30 minutes (or right away with the button in the Sheet).

Japanese editors: see [EDITING.ja.md](EDITING.ja.md).

```
content/          Starting copy of the Sheet's six tabs (strings, schedule, people, gallery, logos, partners)
assets/photos/    Event photos (resized, location data removed)
assets/style.css  All styling; colors and fonts are at the top
build.mjs         Reads the Sheet (or content/*.csv) and writes the site to dist/
apps-script/      Optional "Update website now" button for the Sheet
.github/workflows/deploy.yml   Builds and publishes on push, every 30 min, or on demand
```

No npm install needed: just Node 18+.

## One-time setup

### 1. Create the Google Sheet
1. Create a new Google Sheet in a **shared Drive** (so it outlives any one student's account).
2. Make six tabs named exactly `strings`, `schedule`, `people`, `gallery`, `logos`, `partners`.
3. Into each tab, import the matching CSV from `content/`: *File → Import → Upload → Replace current sheet*.
4. Select all cells in each tab → *Format → Number → Plain text*. (Otherwise Google may turn times like `09:30` into dates.)
5. *Share → General access → Anyone with the link → Viewer.* The build reads the Sheet anonymously; the content is public on the website anyway. Give the Japanese team **Editor** access by name.
6. Copy the Sheet ID from its URL: `docs.google.com/spreadsheets/d/`**`THIS_PART`**`/edit`.

### 2. Create the GitHub repository
1. Create a GitHub **organization** for the symposium (free), and a repository inside it. Add next year's organizers as owners before you hand over.
2. Push this folder to the `main` branch.
3. *Settings → Pages → Build and deployment → Source: GitHub Actions.*
4. *Settings → Secrets and variables → Actions → Variables → New repository variable:* `SHEET_ID` = the ID from step 1.6. Until this is set, the site is built from `content/*.csv` in the repo, and the 30-minute rebuild stays off.
5. Every push to `main` builds and publishes the site (*Actions → Build and deploy* shows progress). It appears at `https://<owner>.github.io/<repo>/` until you add a custom domain.

### 3. Optional: "Update website now" button in the Sheet
Follow the comments at the top of [apps-script/rebuild.gs](apps-script/rebuild.gs). It needs a fine-grained GitHub token scoped to just this repository.

## How the Sheet works

**`strings` tab**: one row per piece of text.

| column | meaning |
|---|---|
| `key` | ID the code uses. Don't change it. |
| `page` | Which page it's on (for finding things; the code ignores it) |
| `en`, `ja` | The text. Empty `ja` shows the English text until translated. |
| `status` | `draft` → `translated` → `checked`. The build log lists rows that aren't `checked`. |
| `notes` | Free space for comments between the two teams |

Inside a cell: a blank line starts a new paragraph, `**bold**`, and `[link text](https://…)` work.

**`schedule` tab**: one row per session, in order. Rows with the same `day_en` are grouped into one table. While the tab has no rows, the page shows the `schedule.tba` text instead.

**`gallery` tab**: photos in the "2026 symposium" carousel on the home page, in the order they appear. The carousel advances every 6 seconds, pauses while the pointer is over it, and has previous/next and dot controls; it does not advance on its own for visitors whose system asks for reduced motion. `image` is a path in the repo (`assets/photos/…`) or a direct `https://` image link; `alt_en` / `alt_ja` describe each photo for screen readers (they are not shown on the page). Delete all rows to hide the section.

**Photos elsewhere**: rows in `strings` ending in `.image` (`home.hero.image`, `home.keynote.image`, `team.image`, …) hold a path or link; leave a cell empty to show no photo.

**Adding new photos**: put them in `assets/photos/` at about 1400px wide (2000px for the top photo), as JPEG under ~300 KB. Strip location data first: phone photos often include GPS. Photos linked straight from Google Drive are not reliable; copy them into the repo instead.

**`people` tab**: `group` is `chair` (the two co-chairs, shown side by side at the same size on the Team page), `organizer` (listed below the chairs) or `keynote` (shown on the home page). `photo_url` is optional: a square photo in the repo (`assets/people/…`) or a direct `https://` link to an image file. An empty `name_ja` shows the English name on the Japanese page. `bio_en` / `bio_ja` are optional: when filled, a **View bio** button appears under that person and opens the bio (a blank line starts a new paragraph).

## Working on the code

```bash
node build.mjs
```

```bash
npx serve dist
```

Without `SHEET_ID` the build uses `content/*.csv`. To build from the live Sheet locally:

```bash
SHEET_ID=your-sheet-id node build.mjs
```

The build log lists keys the code uses that are missing from the Sheet, rows not yet translated, and rows not yet `checked`.

To add a new piece of text: use `t("some.new.key")` in `build.mjs`, then add a row with that key to the `strings` tab.

To add a page: add it to `PAGES` and write a function for it in `renderers` in `build.mjs`.

## Things to know
- If the Sheet can't be read, the build fails on purpose and the previous version of the site stays online.
- GitHub turns off scheduled workflows in repositories with no commits for 60 days. If Sheet edits stop showing up, push any commit, or re-enable the workflow under *Actions*.
- **Custom domain:** no `CNAME` file is needed; with GitHub Actions deploys the domain lives in the repository settings.
  1. At your domain registrar, add DNS records. For a subdomain like `www.example.org`: a `CNAME` record pointing to `<owner>.github.io`. For the bare domain `example.org`: `A` records to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`.
  2. *Settings → Pages → Custom domain*: enter the domain and save. Once the DNS check passes, tick **Enforce HTTPS** (the certificate can take up to a day).
  3. Recommended: verify the domain under your GitHub account's *Settings → Pages* so nobody else can claim it.
  4. For a u-tokyo address, ask the university's IT department to add the record for you.
- **Edit mode is never published.** The workflow deploys only the built `dist/` folder, which contains no edit-mode code, and it stops if any ever appears there. `edit.mjs` and `tools/` stay in the repo for local use.
- Registration stays on Google Forms: paste the form link into the `register.form_url` row (both columns). Until then the Register page says registration opens soon.

## Logos

The `logos` tab lists the institution emblems shown at the left of the header on every page, in order: `image` (a file in `assets/logos/` or an https link) and `name_en` / `name_ja` (alt text, also shown on hover). The current emblems are cropped from logo files on Wikimedia Commons, which lists them as public domain. They are still trademarks: check each institution's rules on using its emblem (Harvard, Mass General Brigham and UTokyo all have brand offices).

## Edit mode (click text on the page to change it)

```bash
node edit.mjs
```

Open http://localhost:4322/en/ (or `/ja/`), press **Edit text** in the bar at the bottom left, then click any text. A panel shows the cell it came from, with the other language beside it for reference. **Save** writes the change into `content/*.csv`, sets that row's `status` to `edited-en` or `edited-ja`, and rebuilds; the page reloads with the change. Turn **Edit text** off to click links normally.

- The other language is not changed automatically. The build lists every `edited-…` row under "other language needs updating", so you (or Claude) can translate them, then set the status back to `draft` or `checked`.
- Text made from several cells at once (for example the date and venue line at the bottom of the home page) can't be clicked; edit those cells directly.
- Edit mode works on the CSV files in this repo. Once the site reads from the Google Sheet (`SHEET_ID` is set), make changes in the Sheet instead, or they'll be overwritten.
- It only runs on your own computer (it listens on 127.0.0.1) and is never part of the published site.

**`partners` tab**: the Sponsors page. `group` is `nonprofit` (Non-profit partners: one row each, the `logo` beside the description in `note_en` / `note_ja`, as on the 2026 site) or `industry` (Past industry sponsors: logos only). `logo` is a transparent PNG in `assets/partners/` or `assets/sponsors/`, or an https link; the name is its alt text. If the logo file isn't in the repo yet, a partner shows its name instead and a sponsor is left out, so nothing appears broken. Rows show in order. An optional `url` (https only) makes the name or logo a link. Delete all rows of a group to hide that list.

**Venue map** (Schedule page): the `schedule.map.*` strings. `schedule.map.query` is what Google Maps searches for; empty it to hide the map.
