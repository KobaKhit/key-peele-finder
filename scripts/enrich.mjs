#!/usr/bin/env node
/**
 * Merge YouTube + Wikipedia + IMDb (+ transcripts) →
 * src/data/sketches.json and src/data/episodes.json
 */
import fs from "node:fs";
import path from "node:path";
import stringSimilarity from "string-similarity";
import { ROOT } from "./load-env.mjs";

const RAW = path.join(ROOT, "raw");
const INFO_DIR = path.join(RAW, "info");
const DATA_DIR = path.join(ROOT, "src", "data");
const OVERRIDES_PATH = path.join(ROOT, "scripts", "overrides.json");
const GUEST_OVERRIDES_PATH = path.join(ROOT, "scripts", "guestOverrides.json");

const DROP_TITLE_RE =
  /compilation|best of|interview|promo|behind the scenes|#shorts|trailer|super.?bowl|sblviii|paramount\+|nickelodeon|fan.?favorite|most.?watched|top\s*\d+|every\s+\w+\s+sketch|funniest|craziest|wildest|strangest|nightmare|hospital sketches|best\s+(sci|tv|basketball)|all.?time|master.?class|minutes?\s+(straight|of)|days?\s+until|don.?t\s+miss|drop\s+the\s+name|who\s+are\s+you\s+betting|the\s+big\s+names|key\s+(vs|&)\s+peele.?s?\s+(questionable|supernatural|unforgettable|worst)|key\s+and\s+peele.?s?\s+(questionable|supernatural|unforgettable|worst|alter)/i;

const MIN_DURATION = 45;
const MAX_DURATION = 20 * 60;

/** Keyword → character names */
const CHARACTER_HINTS = [
  { re: /\bluther\b|anger\s*translator/i, chars: ["Luther", "Obama"] },
  { re: /\bobama\b|president\s*obama|barack|college\s*years/i, chars: ["Obama"] },
  {
    re: /\bgarvey\b|a-?a-?ron|a\s*a\s*ron|substitute\s*teacher|jayquellin|balakay|dee.?nice/i,
    chars: ["Mr. Garvey", "A-A-Ron"],
  },
  { re: /\bwendell\b|sex\s*addict|superman\s*bed|power\s*of\s*wings/i, chars: ["Wendell"] },
  { re: /\bmeegan\b|meagan'?s?\s*fight|fighting\s*meegan/i, chars: ["Meegan"] },
  { re: /\bandr[eé]\b|andre\s*(and|&)\s*meegan|meegan\s*(and|&)\s*andr/i, chars: ["André"] },
  { re: /\brafi\b/i, chars: ["Rafi"] },
  { re: /\bdevon\b|de\s*von\b|d[eé]von/i, chars: ["DeVon"] },
  { re: /\bvalet|liams?\s*neeson|mel\s*gibson|anne\s*hathaway|game\s*of\s*thrones/i, chars: ["Valets"] },
  {
    re: /east\s*\/?\s*west\s*(college\s*)?bowl|hingle\s*mccringleberry|football\s*names?|mccringleberry|d'?glester|juggbot|sequario/i,
    chars: ["Hingle McCringleberry", "East/West Bowl"],
  },
  { re: /\bvandaveon\b|van\s*daveon/i, chars: ["Vandaveon"] },
  { re: /\blashawn\b|la\s*shawn/i, chars: ["LaShawn"] },
  {
    re: /continental\s*breakfast|i'?ll?\s*have\s*the\s*continental/i,
    chars: ["Continental Breakfast"],
  },
  { re: /ice-?t\b|puppy\s*dog|rihanna\s*and\s*chris/i, chars: ["Ice-T Puppy"] },
  { re: /\bdubstep\b|wub\s*wub/i, chars: ["Dubstep"] },
  { re: /\bslap-?ass\b/i, chars: ["Slap-Ass"] },
  { re: /\bmetta\b|world\s*news/i, chars: ["Metta World Peace"] },
  { re: /\bnooice\b|no+\s*ice/i, chars: ["Nooice"] },
  { re: /little\s*homie|parole\s*officer.*puppet|puppet.*convict/i, chars: ["Little Homie"] },
  { re: /sex\s*detective/i, chars: ["Sex Detective"] },
  { re: /\bmc\s*mom\b/i, chars: ["MC Mom"] },
  { re: /black\s*republicans?/i, chars: ["Black Republicans"] },
  { re: /les\s*mis|les\s*miserables/i, chars: ["Les Mis"] },
  { re: /pussy\s*on\s*the\s*chainwax|chainwax/i, chars: ["Pussy on the Chainwax"] },
  { re: /high\s*on\s*potenuse|potenuse/i, chars: ["High On Potenuse"] },
  { re: /karim|jahar|scope\s*out\s*the\s*gym/i, chars: ["Karim and Jahar"] },
  { re: /phone\s*call|phone\s*voice|code\s*switch|talking\s*white|phone\s*voice/i, chars: ["Phone Call"] },
];

const TAG_HINTS = [
  { re: /\bschool\b|teacher|classroom|roll\s*call|substitute|wizard\s*school|hogwarts/i, tags: ["school"] },
  // Avoid bare "bowl" — channel boilerplate mentions East/West Bowl on every video
  {
    re: /\bsports?\b|football|basketball|athlete|quarterback|concussion|aerobics|soccer|f[uú]tbol|east\s*\/?\s*west\s*(college\s*)?bowl|super\s*bowl|bowl\s*game/i,
    tags: ["sports"],
  },
  { re: /\bhorror|zombie|scary|haunted|vampire|demon|possession|centipede/i, tags: ["horror"] },
  { re: /\bmusic|rap|rapper|singer|band|karaoke|hype\s*man|dubstep|a\s*cappella|choir|funk|outkast|mc\s*mom/i, tags: ["music"] },
  { re: /\bdate|dating|relationship|girlfriend|boyfriend|marriage|wedding|break\s*up|meegan|andr/i, tags: ["relationships"] },
  { re: /\boffice|workplace|\bboss\b|coworker|interview|telemarketer/i, tags: ["workplace"] },
  { re: /\brace|racist|systemic\s*racism|slave|civil\s*(war|rights)|biracial|\bhood\b|n-?word/i, tags: ["race"] },
  { re: /\bpolice|cop\b|arrest|cia|interrogation|tsa/i, tags: ["police"] },
  { re: /\babsurd|weird|crazy|alien|imposter|cult\b|heist/i, tags: ["absurd"] },
  { re: /\bname|pronounc|a-?a-?ron|garvey|hingle|mccringle/i, tags: ["names"] },
  { re: /\bpolitics|obama|president|republican|democrat|election|\bluther\b|anger\s*translator/i, tags: ["politics"] },
  { re: /\bplane|airline|airport|boarding|flight\s*attendant/i, tags: ["travel"] },
  { re: /\bgangsta|gangster|thug|standoff|drive.?by/i, tags: ["crime"] },
  { re: /\bfood|restaurant|breakfast|bagel|barbecue|soul\s*food|froyo|pizza|cooking/i, tags: ["food"] },
  { re: /\bsex|sexy|cunnilingus|strip\s*club|dicknanigans/i, tags: ["sex"] },
];

const VIBE_HINTS = [
  { re: /\bclassic|iconic|legendary/i, vibes: ["classic"] },
  { re: /\bchaos|chaotic|freak|panic|scream|meltdown|aggressive/i, vibes: ["chaotic"] },
  { re: /\bdark|grim|disturbing|terrorist|murder|interrogation/i, vibes: ["dark"] },
  { re: /\bwholesome|sweet|heartwarming|cute\s*pupp/i, vibes: ["wholesome"] },
  { re: /\bawkward|cringe|uncomfortable|rear-?ended/i, vibes: ["awkward"] },
  { re: /\bsatire|political|\bobama\b|president|\bluther\b|republican|democrat|election/i, vibes: ["satire"] },
  { re: /\babsurd|surreal|weird|alien|zombie|hogwarts/i, vibes: ["absurd"] },
  { re: /\bheartwarming|emotional|tear|cry\b/i, vibes: ["emotional"] },
  { re: /\bvulgar|uncensored|nsfw|dick|cock\s*block|pussy/i, vibes: ["raunchy"] },
];

/**
 * Channel descriptions append a fixed "About Key & Peele" blurb that names
 * Wendell, East/West Bowl, Obama/Luther — matching against full descriptions
 * polluted every sketch. Use title + the actual sketch blurb only.
 */
function sketchBlurb(description = "") {
  const raw = String(description || "");
  const cut = raw.split(/About Key\s*&\s*Peele|Subscribe to Comedy Central|Follow Key\s*&\s*Peele/i)[0];
  return cut
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join("\n")
    .slice(0, 500);
}

function matchHaystack(title, description) {
  return `${title}\n${sketchBlurb(description)}`;
}

function readJson(p, fallback = null) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function slugify(title) {
  return (
    String(title)
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "sketch"
  );
}

function normalizeTitle(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/key\s*&\s*peele|key\s+and\s+peele/g, "")
    .replace(/[''']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(pt|part)\s*\d+\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strip Key & Peele branding from display titles */
function cleanDisplayTitle(raw) {
  return (
    String(raw || "")
      .replace(/^\s*Key\s*&\s*Peele\s*[-–—:|]\s*/i, "")
      .replace(/^\s*Key\s+and\s+Peele\s*[-–—:|]\s*/i, "")
      .replace(/\s*[-–—|]\s*Key\s*&\s*Peele\s*$/i, "")
      .replace(/\s*[-–—|]\s*Key\s+and\s+Peele\s*$/i, "")
      .replace(/\s*#\S+$/g, "")
      .trim() || String(raw || "")
  );
}

function loadYoutubeVideos() {
  /** @type {Map<string, any>} */
  const byId = new Map();

  const dumpPath = path.join(RAW, "channel_dump.json");
  if (fs.existsSync(dumpPath)) {
    try {
      const dump = JSON.parse(fs.readFileSync(dumpPath, "utf8"));
      for (const e of dump.entries || []) {
        const id = e?.id;
        if (!id || typeof id !== "string") continue;
        byId.set(id, {
          id,
          title: e.title || id,
          description: e.description || "",
          duration: Number(e.duration) || 0,
          uploadDate: e.upload_date || null,
          viewCount: Number(e.view_count) || 0,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          tags: e.tags || [],
          url: e.url?.startsWith("http")
            ? e.url
            : `https://www.youtube.com/watch?v=${id}`,
        });
      }
    } catch {
      /* ignore corrupt dump */
    }
  }

  if (fs.existsSync(INFO_DIR)) {
    const files = fs.readdirSync(INFO_DIR).filter((f) => f.endsWith(".info.json"));
    for (const f of files) {
      try {
        const info = JSON.parse(fs.readFileSync(path.join(INFO_DIR, f), "utf8"));
        const id = info.id || f.replace(/\.info\.json$/, "");
        if (!id || id.length !== 11) continue;
        const prev = byId.get(id) || {};
        byId.set(id, {
          id,
          title: info.title || info.fulltitle || prev.title || id,
          description: info.description || prev.description || "",
          duration: Number(info.duration) || prev.duration || 0,
          uploadDate: info.upload_date || prev.uploadDate || null,
          viewCount: Number(info.view_count) || prev.viewCount || 0,
          thumbnail:
            info.thumbnail ||
            prev.thumbnail ||
            `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          tags: info.tags?.length ? info.tags : prev.tags || [],
          url: info.webpage_url || prev.url || `https://www.youtube.com/watch?v=${id}`,
        });
      } catch {
        /* skip bad file */
      }
    }
  }

  return [...byId.values()];
}

function isSketchCandidate(v) {
  const title = v.title || "";
  if (DROP_TITLE_RE.test(title)) return false;
  if (/^every\b/i.test(title)) return false;
  if (/\b(every|funniest|craziest|wildest|strangest|best|top|most|all.?out)\b.+\bsketches?\b/i.test(title)) {
    return false;
  }
  if (/\b(fan.?favorite|most.?watched|moments?|highlights?)\b/i.test(title)) return false;
  if (/\bbest (songs?|celebrity|impressions?|fashion)\b/i.test(title)) return false;
  if (/\bmost over.?the.?top\b/i.test(title)) return false;
  if (/\bkey\s*&\s*peele.?s?\s+(most|best|coldest|funniest|craziest|wildest|biggest|fiercest|bravest|next.?level)\b/i.test(title)) {
    return false;
  }
  if (/\b(bloopers?|miscommunications?|rivalries|trash\s*talk|rule\s*breakers|executive\s*sketches)\b/i.test(title)) {
    return false;
  }
  if (/#keyandpeele|#halloween|#michaeljackson/i.test(title) && (v.duration || 0) < 90) {
    return false;
  }
  if (v.duration > 0 && (v.duration < MIN_DURATION || v.duration > MAX_DURATION)) {
    return false;
  }
  if (/#short/i.test(v.description || "") || /#short/i.test(title)) return false;
  return true;
}

function attachCharacters(title, description) {
  const hay = matchHaystack(title, description);
  const set = new Set();
  for (const { re, chars } of CHARACTER_HINTS) {
    if (re.test(hay)) chars.forEach((c) => set.add(c));
  }
  return [...set];
}

/** Theme tags from title + sketch blurb only (skip YT SEO tags — too noisy). */
function attachTags(title, description, _ytTags = []) {
  const hay = matchHaystack(title, description);
  const set = new Set();
  for (const { re, tags } of TAG_HINTS) {
    if (re.test(hay)) tags.forEach((t) => set.add(t));
  }
  return [...set];
}

function attachVibes(title, description) {
  const hay = matchHaystack(title, description);
  const set = new Set();
  for (const { re, vibes } of VIBE_HINTS) {
    if (re.test(hay)) vibes.forEach((v) => set.add(v));
  }
  if (set.size === 0) set.add("classic");
  return [...set];
}

function quoteSnippets(transcript) {
  if (!transcript) return [];
  const lines = transcript
    .split(/(?<=[.!?])\s+|\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length >= 8 && l.length <= 80)
    .filter((l) => !/^(\[|\(|music|applause|laughter)/i.test(l));
  const picks = [];
  for (const line of lines) {
    if (picks.length >= 3) break;
    if (/[!?]|aaron|a-a-ron|obama|luther|garvey/i.test(line) || line.length <= 50) {
      picks.push(line.slice(0, 80));
    }
  }
  if (picks.length === 0) {
    for (const line of lines.slice(0, 3)) picks.push(line.slice(0, 80));
  }
  return picks.slice(0, 3);
}

function deepCutScores(videos) {
  const withViews = videos
    .map((v) => ({ id: v.id, log: Math.log10(Math.max(v.viewCount, 1)) }))
    .sort((a, b) => a.log - b.log);
  const n = withViews.length;
  const map = new Map();
  if (n === 0) return map;
  withViews.forEach((row, i) => {
    const quintile = Math.min(4, Math.floor((i / n) * 5));
    map.set(row.id, 5 - quintile);
  });
  return map;
}

function buildWikiSketchIndex(wiki) {
  /** @type {{ title: string, episode: object }[]} */
  const entries = [];
  for (const ep of wiki?.episodes || []) {
    for (const title of ep.quotedSketchTitles || []) {
      entries.push({ title, episode: ep });
    }
  }
  return entries;
}

/**
 * Match YouTube titles against Wikipedia episode titles (normalize, strip K&P branding).
 */
function matchEpisodeTitle(video, wikiEpisodes) {
  const normYt = normalizeTitle(video.title);
  if (!normYt || normYt.length < 3) return null;

  let best = { rating: 0, episode: null, title: null };
  for (const ep of wikiEpisodes) {
    const epTitle = ep.title || "";
    const normEp = normalizeTitle(epTitle);
    if (!normEp || normEp.length < 3) continue;

    if (normYt === normEp) {
      return { episode: ep, matchMethod: "episode-title", matchedTitle: epTitle };
    }
    // YT title contains episode title (e.g. "Key & Peele - Dubstep")
    if (normEp.length >= 4 && normYt.includes(normEp)) {
      return { episode: ep, matchMethod: "episode-title", matchedTitle: epTitle };
    }
    // Episode title contains yt title when yt is specific enough
    if (normYt.length >= 6 && normEp.includes(normYt)) {
      return { episode: ep, matchMethod: "episode-title", matchedTitle: epTitle };
    }

    const rating = stringSimilarity.compareTwoStrings(normYt, normEp);
    if (rating > best.rating) {
      best = { rating, episode: ep, title: epTitle };
    }
  }

  // High similarity against episode title (e.g. "Black Hawk Up", "Gangsta Standoff")
  if (best.rating >= 0.72) {
    return {
      episode: best.episode,
      matchMethod: "episode-title",
      matchedTitle: best.title,
    };
  }
  return null;
}

function guestNameInText(name, haystack) {
  if (!name) return false;
  const hay = haystack.toLowerCase();
  const full = name.toLowerCase().trim();
  if (full.length >= 4 && hay.includes(full)) return true;
  // last name if distinctive (length >= 5)
  const parts = full.split(/\s+/).filter(Boolean);
  const last = parts[parts.length - 1];
  if (last && last.length >= 5 && hay.includes(last)) {
    // require first name initial or first token also present when multi-part
    if (parts.length === 1) return true;
    const first = parts[0];
    if (first.length >= 3 && hay.includes(first)) return true;
  }
  return false;
}

/** Pull "feat. X" / "ft. X" / "(featuring X)" names from YouTube titles. */
function extractFeatCameos(title) {
  const out = [];
  const re =
    /\(\s*(?:feat\.?|ft\.?|featuring)\s+([^)]+)\)|(?:feat\.?|ft\.?|featuring)\s+([A-Z][\w.'’-]+(?:\s+(?:&|and)\s+[A-Z][\w.'’-]+|\s+[A-Z][\w.'’-]+)*)/gi;
  let m;
  while ((m = re.exec(title))) {
    const raw = (m[1] || m[2] || "").trim();
    if (!raw) continue;
    for (const part of raw.split(/\s*(?:&|and|,)\s*/i)) {
      const name = part.replace(/[–—-].*$/, "").trim();
      if (name.length >= 3 && name.length < 60) out.push(name);
    }
  }
  return out;
}

function matchEpisode(video, wikiIndex, wikiEpisodes, overrides) {
  const override = overrides[video.id];
  if (override) {
    const ep =
      wikiEpisodes.find(
        (e) =>
          e.overall === override.episodeOverall ||
          (e.season === override.season && e.inSeason === override.episode),
      ) || null;
    return { episode: ep, matchMethod: "manual", matchedTitle: override.title || null };
  }

  const normYt = normalizeTitle(video.title);
  if (!wikiIndex.length && !wikiEpisodes.length) {
    return { episode: null, matchMethod: "none", matchedTitle: null };
  }

  // Exact / near-exact / containment against quoted sketch titles
  for (const { title, episode } of wikiIndex) {
    const normWiki = normalizeTitle(title);
    if (!normWiki) continue;
    if (normWiki === normYt) {
      return { episode, matchMethod: "wikipedia-title-quote", matchedTitle: title };
    }
    if (normYt.includes(normWiki) || (normWiki.length > 10 && normWiki.includes(normYt))) {
      return { episode, matchMethod: "wikipedia-title-quote", matchedTitle: title };
    }
  }

  if (wikiIndex.length) {
    const candidates = wikiIndex.map((e) => e.title);
    const { bestMatch } = stringSimilarity.findBestMatch(
      normYt || video.title,
      candidates.map(normalizeTitle),
    );
    if (bestMatch.rating >= 0.5) {
      const hit =
        wikiIndex[bestMatch.bestMatchIndex] ||
        wikiIndex.find((e) => normalizeTitle(e.title) === bestMatch.target);
      return {
        episode: hit?.episode || null,
        matchMethod: "fuzzy",
        matchedTitle: hit?.title || bestMatch.target,
      };
    }
  }

  // Match against Wikipedia episode titles
  const epTitleHit = matchEpisodeTitle(video, wikiEpisodes);
  if (epTitleHit) return epTitleHit;

  // Keyword overlap with season 1–2 prose summaries
  let best = { score: 0, episode: null };
  const ytTokens = new Set(normYt.split(" ").filter((t) => t.length > 3));
  for (const ep of wikiEpisodes) {
    if ((ep.quotedSketchTitles || []).length) continue;
    const summary = normalizeTitle(ep.shortSummary || "");
    if (!summary) continue;
    let score = 0;
    for (const t of ytTokens) {
      if (summary.includes(t)) score += 1;
    }
    if (score > best.score) best = { score, episode: ep };
  }
  if (best.score >= 2) {
    return { episode: best.episode, matchMethod: "summary-keyword", matchedTitle: null };
  }

  return { episode: null, matchMethod: "unmatched", matchedTitle: null };
}

function findImdb(imdbEps, season, episode) {
  if (season == null || episode == null) return null;
  return imdbEps.find((e) => e.season === season && e.episode === episode) || null;
}

function uniqueSlug(base, used) {
  let slug = base;
  let n = 2;
  while (used.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  used.add(slug);
  return slug;
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const videos = loadYoutubeVideos().filter(isSketchCandidate);
  const wiki = readJson(path.join(RAW, "wikipedia_episodes.json"), { episodes: [] });
  const imdbEps = readJson(path.join(RAW, "imdb_episodes.json"), []);
  const guestsByTconst = readJson(path.join(RAW, "imdb_guests.json"), {});
  const transcripts = readJson(path.join(RAW, "transcripts.json"), {}) || {};
  const overrides = readJson(OVERRIDES_PATH, {}) || {};
  const guestOverrides = readJson(GUEST_OVERRIDES_PATH, {}) || {};

  const wikiEpisodes = wiki.episodes || [];
  const wikiIndex = buildWikiSketchIndex(wiki);
  const deepCuts = deepCutScores(videos);
  const usedSlugs = new Set();

  const sketches = [];
  const sketchIdsByOverall = new Map();

  for (const v of videos) {
    const { episode: wikiEp, matchMethod } = matchEpisode(
      v,
      wikiIndex,
      wikiEpisodes,
      overrides,
    );

    const season = wikiEp?.season ?? null;
    const inSeason = wikiEp?.inSeason ?? null;
    const imdb = findImdb(imdbEps, season, inSeason);
    const tconst = imdb?.tconst;
    const episodeGuests = (tconst && guestsByTconst[tconst]) || [];

    const transcript = transcripts[v.id] ?? null;
    const title = cleanDisplayTitle(v.title);

    const hay = `${v.title}\n${v.description || ""}`;
    const cameos = [];
    const cameoSeen = new Set();

    const pushCameo = (name) => {
      if (!name) return;
      const key = name.toLowerCase();
      if (cameoSeen.has(key)) return;
      cameoSeen.add(key);
      cameos.push(name);
    };

    if (guestOverrides[v.id]) {
      for (const g of guestOverrides[v.id]) {
        pushCameo(typeof g === "string" ? g : g.name);
      }
    }

    for (const name of extractFeatCameos(v.title)) pushCameo(name);

    // Sketch-level cameos when guest name appears in YT title/description
    for (const g of episodeGuests) {
      const name = typeof g === "string" ? g : g.name;
      if (!name) continue;
      if (guestNameInText(name, hay)) pushCameo(name);
    }

    const ytDesc = (v.description || "").split("\n")[0].slice(0, 400).trim();
    const description = ytDesc || "";

    const episodeGuestNames = episodeGuests
      .map((g) => (typeof g === "string" ? g : g.name))
      .filter(Boolean);

    const sketch = {
      id: v.id,
      title,
      slug: uniqueSlug(slugify(title), usedSlugs),
      season: season ?? 0,
      episode: inSeason ?? 0,
      episodeTitle: wikiEp?.title || "",
      episodeOverall: wikiEp?.overall ?? 0,
      airDate: wikiEp?.airDate || "",
      description,
      youtubeId: v.id,
      thumbnail: v.thumbnail,
      durationSeconds: v.duration || 0,
      characters: attachCharacters(title, v.description),
      cameos,
      episodeGuests: episodeGuestNames,
      tags: attachTags(title, v.description, v.tags),
      vibes: attachVibes(title, v.description),
      transcript,
      quoteSnippets: quoteSnippets(transcript),
      url: v.url,
      imdbEpisodeId: imdb?.tconst || "",
      imdbRating: imdb?.averageRating ?? null,
      deepCut: deepCuts.get(v.id) ?? 3,
      viewCount: v.viewCount || 0,
      sources: {
        youtube: true,
        wikipediaSummary: Boolean(wikiEp?.shortSummary),
        imdbPlot: Boolean(imdb?.plot),
        matchMethod,
      },
    };

    sketches.push(sketch);

    if (wikiEp?.overall) {
      if (!sketchIdsByOverall.has(wikiEp.overall)) {
        sketchIdsByOverall.set(wikiEp.overall, []);
      }
      sketchIdsByOverall.get(wikiEp.overall).push(v.id);
    }
  }

  sketches.sort((a, b) => {
    if (a.episodeOverall && b.episodeOverall && a.episodeOverall !== b.episodeOverall) {
      return a.episodeOverall - b.episodeOverall;
    }
    return a.title.localeCompare(b.title);
  });

  const episodes = wikiEpisodes.map((ep) => {
    const imdb = findImdb(imdbEps, ep.season, ep.inSeason);
    const tconst = imdb?.tconst;
    const episodeGuests = (tconst && guestsByTconst[tconst]) || [];
    return {
      overall: ep.overall,
      season: ep.season,
      inSeason: ep.inSeason,
      title: ep.title,
      airDate: ep.airDate,
      prodCode: ep.prodCode,
      viewersMillions: ep.viewersMillions,
      wikipediaSummary: ep.shortSummary,
      imdbId: tconst || "",
      imdbRating: imdb?.averageRating ?? null,
      imdbPlot: imdb?.plot ?? null,
      episodeGuests: episodeGuests.map((g) =>
        typeof g === "string"
          ? { name: g }
          : { name: g.name, nconst: g.nconst, category: g.category },
      ),
      sketchIds: sketchIdsByOverall.get(ep.overall) || [],
    };
  });

  const sketchesPath = path.join(DATA_DIR, "sketches.json");
  const episodesPath = path.join(DATA_DIR, "episodes.json");
  fs.writeFileSync(sketchesPath, JSON.stringify(sketches, null, 2));
  fs.writeFileSync(episodesPath, JSON.stringify(episodes, null, 2));

  const matched = sketches.filter(
    (s) => s.sources.matchMethod !== "unmatched" && s.sources.matchMethod !== "none",
  ).length;
  console.log(`Wrote ${sketchesPath} (${sketches.length} sketches, ${matched} episode-matched)`);
  console.log(`Wrote ${episodesPath} (${episodes.length} episodes)`);
}

main();
