#!/usr/bin/env node
/**
 * Download IMDb non-commercial datasets (if missing), stream-filter Key & Peele
 * episodes (parentTconst tt1981558), extract guest principals, optionally fetch OMDb plots.
 * Writes raw/imdb_episodes.json + raw/imdb_guests.json.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import readline from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream, createReadStream } from "node:fs";
import { ROOT } from "./load-env.mjs";

// Verified against title.basics: "Key and Peele" tvSeries (guide's tt1488757 is wrong)
const SERIES_TCONST = "tt1981558";
const RAW = path.join(ROOT, "raw");
const IMDB_DIR = path.join(RAW, "imdb");
const OMDB_DIR = path.join(RAW, "omdb");
const OUT_EPISODES = path.join(RAW, "imdb_episodes.json");
const OUT_GUESTS = path.join(RAW, "imdb_guests.json");

const DATASETS = [
  "title.episode.tsv.gz",
  "title.basics.tsv.gz",
  "title.ratings.tsv.gz",
  "title.principals.tsv.gz",
  "name.basics.tsv.gz",
];

const BASE_URL = "https://datasets.imdbws.com/";

/** Known hosts — prefer nconst when present */
const EXCLUDE_NCONSTS = new Set([
  "nm0451148", // Keegan-Michael Key
  "nm1443502", // Jordan Peele
]);

/** Case-insensitive exact name exclusions */
const EXCLUDE_NAMES_EXACT = new Set(
  [
    "keegan-michael key",
    "keegan michael key",
    "jordan peele",
  ].map((s) => s.toLowerCase()),
);

const PRINCIPAL_CATEGORIES = new Set(["actor", "actress", "self"]);

function ensureDirs() {
  fs.mkdirSync(IMDB_DIR, { recursive: true });
  fs.mkdirSync(OMDB_DIR, { recursive: true });
}

async function downloadIfMissing(filename) {
  const dest = path.join(IMDB_DIR, filename);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
    console.log(`  exists: ${filename}`);
    return dest;
  }
  const url = BASE_URL + filename;
  console.log(`  downloading ${url}…`);
  const res = await fetch(url, {
    headers: { "User-Agent": "KPSketchFinder/1.0 (personal project; local build)" },
  });
  if (!res.ok) throw new Error(`Download failed ${filename}: HTTP ${res.status}`);
  const body = Readable.fromWeb(res.body);
  await pipeline(body, createWriteStream(dest));
  console.log(`  saved ${dest}`);
  return dest;
}

function openTsvGz(filePath) {
  const stream = createReadStream(filePath).pipe(zlib.createGunzip());
  return readline.createInterface({ input: stream, crlfDelay: Infinity });
}

async function loadEpisodes() {
  const episodePath = path.join(IMDB_DIR, "title.episode.tsv.gz");
  const episodes = new Map(); // tconst -> { tconst, season, episode }
  const rl = openTsvGz(episodePath);
  let header = true;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    const [tconst, parentTconst, seasonNumber, episodeNumber] = line.split("\t");
    if (parentTconst !== SERIES_TCONST) continue;
    const season = seasonNumber === "\\N" ? null : Number(seasonNumber);
    const episode = episodeNumber === "\\N" ? null : Number(episodeNumber);
    episodes.set(tconst, { tconst, season, episode });
  }
  return episodes;
}

async function joinBasics(episodes) {
  const basicsPath = path.join(IMDB_DIR, "title.basics.tsv.gz");
  const needed = new Set(episodes.keys());
  const rl = openTsvGz(basicsPath);
  let header = true;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    const cols = line.split("\t");
    const tconst = cols[0];
    if (!needed.has(tconst)) continue;
    const title = cols[2] === "\\N" ? cols[3] : cols[2]; // primaryTitle / originalTitle
    episodes.get(tconst).title = title === "\\N" ? null : title;
    needed.delete(tconst);
    if (needed.size === 0) break;
  }
}

async function joinRatings(episodes) {
  const ratingsPath = path.join(IMDB_DIR, "title.ratings.tsv.gz");
  const needed = new Set(episodes.keys());
  const rl = openTsvGz(ratingsPath);
  let header = true;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    const [tconst, averageRating, numVotes] = line.split("\t");
    if (!needed.has(tconst)) continue;
    const ep = episodes.get(tconst);
    ep.averageRating = Number(averageRating);
    ep.numVotes = Number(numVotes);
    needed.delete(tconst);
    if (needed.size === 0) break;
  }
}

/**
 * Stream title.principals for episode tconsts; collect actor/actress/self rows.
 * @returns {Map<string, { nconst: string, category: string }[]>}
 */
async function loadPrincipals(episodeTconsts) {
  const principalsPath = path.join(IMDB_DIR, "title.principals.tsv.gz");
  /** @type {Map<string, { nconst: string, category: string }[]>} */
  const byTconst = new Map();
  for (const t of episodeTconsts) byTconst.set(t, []);

  const needed = new Set(episodeTconsts);
  const rl = openTsvGz(principalsPath);
  let header = true;
  let matched = 0;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    // tconst, ordering, nconst, category, job, characters
    const cols = line.split("\t");
    const tconst = cols[0];
    if (!needed.has(tconst)) continue;
    const nconst = cols[2];
    const category = cols[3];
    if (!PRINCIPAL_CATEGORIES.has(category)) continue;
    byTconst.get(tconst).push({ nconst, category });
    matched += 1;
  }
  console.log(`  principals rows for episodes: ${matched}`);
  return byTconst;
}

async function resolveNames(nconsts) {
  const namesPath = path.join(IMDB_DIR, "name.basics.tsv.gz");
  /** @type {Map<string, string>} */
  const names = new Map();
  const needed = new Set(nconsts);
  if (needed.size === 0) return names;

  const rl = openTsvGz(namesPath);
  let header = true;
  for await (const line of rl) {
    if (header) {
      header = false;
      continue;
    }
    const cols = line.split("\t");
    const nconst = cols[0];
    if (!needed.has(nconst)) continue;
    const primaryName = cols[1] === "\\N" ? null : cols[1];
    if (primaryName) names.set(nconst, primaryName);
    needed.delete(nconst);
    if (needed.size === 0) break;
  }
  return names;
}

/**
 * Exclude Key & Peele (by nconst or careful name match).
 */
function isExcludedCast(nconst, name) {
  if (EXCLUDE_NCONSTS.has(nconst)) return true;
  const n = String(name || "").trim().toLowerCase();
  if (!n) return false;
  if (EXCLUDE_NAMES_EXACT.has(n)) return true;
  // Bare "Key" / "Peele" alone
  if (n === "key" || n === "peele") return true;
  // First + last both present
  if (
    (n.includes("keegan") && n.includes("key")) ||
    (n.includes("jordan") && n.includes("peele"))
  ) {
    return true;
  }
  return false;
}

async function buildGuests(episodeTconsts) {
  console.log("Loading principals for guest cast…");
  const principals = await loadPrincipals(episodeTconsts);
  const allNconsts = new Set();
  for (const rows of principals.values()) {
    for (const r of rows) allNconsts.add(r.nconst);
  }
  console.log(`Resolving ${allNconsts.size} names…`);
  const names = await resolveNames([...allNconsts]);

  /** @type {Record<string, { nconst: string, name: string, category: string }[]>} */
  const guests = {};
  let guestCount = 0;
  for (const tconst of episodeTconsts) {
    const seen = new Set();
    const list = [];
    for (const row of principals.get(tconst) || []) {
      if (seen.has(row.nconst)) continue;
      seen.add(row.nconst);
      const name = names.get(row.nconst) || null;
      if (!name) continue;
      if (isExcludedCast(row.nconst, name)) continue;
      list.push({ nconst: row.nconst, name, category: row.category });
      guestCount += 1;
    }
    if (list.length) guests[tconst] = list;
  }
  console.log(`  ${guestCount} guest credits across ${Object.keys(guests).length} episodes`);
  return guests;
}

async function fetchOmdbPlots(episodeList) {
  const key = process.env.OMDB_API_KEY;
  if (!key) {
    console.log("No OMDB_API_KEY in ../.env — skipping OMDb plots");
    return;
  }
  console.log(`Fetching OMDb plots for ${episodeList.length} episodes…`);
  for (const ep of episodeList) {
    const cachePath = path.join(OMDB_DIR, `${ep.tconst}.json`);
    if (fs.existsSync(cachePath)) {
      const cached = JSON.parse(fs.readFileSync(cachePath, "utf8"));
      ep.plot = cached.Plot && cached.Plot !== "N/A" ? cached.Plot : null;
      continue;
    }
    const url = `https://www.omdbapi.com/?i=${ep.tconst}&plot=full&apikey=${key}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      fs.writeFileSync(cachePath, JSON.stringify(data, null, 2));
      ep.plot = data.Plot && data.Plot !== "N/A" ? data.Plot : null;
      await new Promise((r) => setTimeout(r, 250));
    } catch (err) {
      console.warn(`  OMDb fail ${ep.tconst}: ${err.message}`);
      ep.plot = null;
    }
  }
}

async function main() {
  ensureDirs();
  console.log("IMDb datasets…");
  for (const f of DATASETS) {
    await downloadIfMissing(f);
  }

  console.log(`Filtering episodes for ${SERIES_TCONST}…`);
  const episodes = await loadEpisodes();
  console.log(`  found ${episodes.size} episode rows`);
  await joinBasics(episodes);
  await joinRatings(episodes);

  const list = [...episodes.values()].sort((a, b) => {
    const s = (a.season ?? 99) - (b.season ?? 99);
    if (s !== 0) return s;
    return (a.episode ?? 99) - (b.episode ?? 99);
  });

  for (const ep of list) {
    if (ep.averageRating == null) ep.averageRating = null;
    if (ep.numVotes == null) ep.numVotes = null;
    if (ep.title == null) ep.title = null;
    ep.plot = null;
  }

  await fetchOmdbPlots(list);

  const guests = await buildGuests(list.map((e) => e.tconst));

  fs.writeFileSync(OUT_EPISODES, JSON.stringify(list, null, 2));
  fs.writeFileSync(OUT_GUESTS, JSON.stringify(guests, null, 2));
  console.log(`Wrote ${OUT_EPISODES} (${list.length} episodes)`);
  console.log(`Wrote ${OUT_GUESTS} (${Object.keys(guests).length} episodes with guests)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
