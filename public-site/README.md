# Call Stack (`cfps.rushabhshah.dev`)

The public, read-only companion to rushabhshah.dev: a conference-CFP radar,
branded `cfp()` / **Call Stack** — the CFP ("call for papers") queue, doubling
as the CS term for a stack of calls. Plain HTML/CSS/JS, no framework, no
server, no build step, and **no write code anywhere in this folder**. It only
ever reads `data/cfps.json`, generated from the private EventAtlas tracker.
Nothing here can create, edit, or delete anything, by design: this is the
piece that's safe to put on the public internet.

It shares its design system (colors, Clash Grotesk/Satoshi/Martian Mono
fonts, the dot-grid background, pill buttons, the light/system/dark toggle)
with rushabhshah.dev, and closes with a "curated by" panel linking back to
the speaking page, blog, and socials — so a visitor who lands here from a
CFP search also discovers who's behind it.

## What it shows

Upcoming conference editions and their CFP status/deadline, filterable by
free-text search, status, country, "closing within N days," and verified-
only, plus a downloadable `.ics` calendar of CFP deadlines. It deliberately
does **not** include anything from `applications`, `talk_ideas`, `speakers`,
or `cfp_sources` — see `src/lib/queries.ts`'s `getPublicCfpExport` for
exactly what's exported.

A **list/map toggle** next to the results count switches to a world map
(D3 + `topojson-client`, country outlines from `world-atlas`'s
`countries-110m.json`, all loaded from jsdelivr at runtime — no map assets
are bundled). Markers are **country-level, not venue-level**: the tracker
only records city/country as text, not geocoded coordinates, so
`geo-data.js` hand-maps each distinct country string to an approximate
centroid rather than fabricating per-event precision. Hovering a marker
lists the conference names in that country; clicking one sets the country
filter and switches back to list view. The map respects whatever filters
(search/status/country/verified/closing-within) are already active, so it
always shows the same subset as the list.

Country names are normalized in `app.js` (`COUNTRY_ALIASES`) before
filtering, counting, or grouping for the map — the underlying tracker has
inconsistent strings for the same place (e.g. "USA" vs. "United States"),
and without normalizing, those would show up as separate, overlapping map
markers and duplicate filter options.

## Regenerating the data

From the project root, with the main app's SQLite file present:

```bash
npm run export:public
```

This overwrites `public-site/data/cfps.json` and `public-site/data/cfps.ics`
from whatever is currently in `data/event-atlas.db`. Nothing else in
`public-site/` changes. Run it any time your tracked events change, then
redeploy.

## Deploying to `cfps.rushabhshah.dev`

This folder ships a `wrangler.jsonc` and `_headers` matching the same
Cloudflare Workers static-assets setup rushabhshah.dev itself uses — no
Worker script, so every request is a free static asset request.

One-time setup:

1. In the Cloudflare dashboard (same account as rushabhshah.dev), add a
   **CNAME** record for `cfps` pointing at your Workers subdomain, or just
   let `wrangler deploy` provision the custom domain route automatically
   (it's already declared in `wrangler.jsonc`).
2. From this directory: `npm install -g wrangler` (if you don't have it)
   then `wrangler login` once.

Every time you want to publish:

```bash
cd event-atlas            # regenerate data from the latest tracker state
npm run export:public
cd public-site
wrangler deploy
```

That's the whole release process — two commands, no CI, no secrets to
leak, because there's nothing here with write access to leak.

### Other static hosts

Since it's just plain files plus a `data/` folder, any static host works if
you'd rather not use Cloudflare for this subdomain:

- **Netlify / Vercel (static)**: point the site root at `public-site/`, no
  build command, no output directory override needed.
- **Local preview**: `npx serve public-site` (not a bare `file://` open —
  the `fetch("data/cfps.json")` call needs an actual HTTP origin).

There is no environment variable, database connection, or secret required
to run this site — it has none to have.
