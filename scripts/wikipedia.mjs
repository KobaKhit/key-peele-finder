#!/usr/bin/env node
/**
 * Fetch & parse Wikipedia "List of Key & Peele episodes" via MediaWiki API.
 * Writes raw/wikipedia_episodes.json
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./load-env.mjs";

const RAW = path.join(ROOT, "raw");
const OUT = path.join(RAW, "wikipedia_episodes.json");
const UA = "KPSketchFinder/1.0 (personal project; local build)";
const API =
  "https://en.wikipedia.org/w/api.php" +
  "?action=parse" +
  "&page=List_of_Key_%26_Peele_episodes" +
  "&prop=wikitext" +
  "&format=json" +
  "&formatversion=2";

function field(block, name) {
  const re = new RegExp(
    `\\|\\s*${name}\\s*=\\s*([\\s\\S]*?)(?=\\n\\s*\\||\\n\\s*\\}\\})`,
    "i",
  );
  const m = block.match(re);
  return m?.[1]?.trim() ?? null;
}

function cleanWikitext(text) {
  if (!text) return null;
  let out = text;
  // Strip nested templates iteratively ({{Main|...}}, refs, etc.)
  for (let i = 0; i < 8; i++) {
    const next = out.replace(/\{\{[^{}]*\}\}/g, "");
    if (next === out) break;
    out = next;
  }
  return out
    .replace(/\[\[([^\]|]*\|)?([^\]]+)\]\]/g, "$2")
    .replace(/\{\{|\}\}/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseAirDate(block) {
  const m = block.match(/\{\{Start date\|(\d{4})\|(\d{1,2})\|(\d{1,2})/i);
  if (!m) return null;
  const [, y, mo, d] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

function extractQuotedSketches(summary) {
  if (!summary) return [];
  const titles = [];
  const re = /"([^"]+)"/g;
  let m;
  while ((m = re.exec(summary))) {
    const t = m[1].trim();
    if (t.length > 1 && t.length < 120) titles.push(t);
  }
  return [...new Set(titles)];
}

function parseEpisodes(wikitext) {
  // Split on Episode list template variants
  const blocks = wikitext.split(/\{\{Episode list\b/i).slice(1);
  const episodes = [];

  for (const raw of blocks) {
    const block = raw;
    const overall = Number(field(block, "EpisodeNumber"));
    if (!Number.isFinite(overall) || overall < 1) continue;

    const titleRaw = field(block, "Title");
    const title = titleRaw
      ?.replace(/\{\{[^}]*\}\}/g, "")
      .replace(/"/g, "")
      .replace(/\[\[([^\]|]*\|)?([^\]]+)\]\]/g, "$2")
      .trim();

    const shortSummary = cleanWikitext(field(block, "ShortSummary"));
    const viewersRaw = field(block, "Viewers");
    const viewersMillions = viewersRaw
      ? Number(String(viewersRaw).replace(/[^\d.]/g, ""))
      : null;

    // Filled after season assignment — only when summary enumerates sketches
    const quotedSketchTitles = [];

    episodes.push({
      overall,
      inSeason: Number(field(block, "EpisodeNumber2")) || null,
      season: null, // filled below from overall / known structure
      title: title || `Episode ${overall}`,
      directedBy: cleanWikitext(field(block, "DirectedBy")),
      writtenBy: cleanWikitext(field(block, "WrittenBy")),
      airDate: parseAirDate(block),
      prodCode: field(block, "ProdCode")?.trim() || null,
      viewersMillions: Number.isFinite(viewersMillions) ? viewersMillions : null,
      shortSummary,
      quotedSketchTitles,
    });
  }

  // Season sizes: 8, 10, 13, 11, 11 (+ special handled separately)
  const seasonSizes = [8, 10, 13, 11, 11];
  let cursor = 1;
  const seasonOfOverall = new Map();
  for (let s = 1; s <= seasonSizes.length; s++) {
    for (let i = 0; i < seasonSizes[s - 1]; i++) {
      seasonOfOverall.set(cursor, s);
      cursor++;
    }
  }

  for (const ep of episodes) {
    // Prefer overall→season map (prod codes for S5 still look like 4xx)
    ep.season = seasonOfOverall.get(ep.overall) ?? null;
    if (!ep.season && ep.prodCode && /^\d/.test(ep.prodCode)) {
      ep.season = Number(ep.prodCode[0]);
    }
    if (!ep.season && /super\s*bowl/i.test(ep.title)) {
      ep.season = 5;
    }
    // Only trust quoted titles from "Sketches are …" enumerations (S3–5 style)
    if (/sketches are\b/i.test(ep.shortSummary || "")) {
      ep.quotedSketchTitles = extractQuotedSketches(ep.shortSummary);
    } else {
      ep.quotedSketchTitles = [];
    }
  }

  return episodes;
}

async function main() {
  fs.mkdirSync(RAW, { recursive: true });
  console.log("Fetching Wikipedia wikitext…");
  const res = await fetch(API, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`MediaWiki HTTP ${res.status}`);
  const data = await res.json();
  const wikitext = data?.parse?.wikitext;
  if (!wikitext) throw new Error("No wikitext in MediaWiki response");

  const episodes = parseEpisodes(wikitext);
  const payload = {
    source:
      "https://en.wikipedia.org/wiki/List_of_Key_%26_Peele_episodes",
    license: "CC BY-SA 4.0",
    fetchedAt: new Date().toISOString(),
    episodes,
    allQuotedSketchTitles: [
      ...new Set(episodes.flatMap((e) => e.quotedSketchTitles)),
    ],
  };

  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(
    `Wrote ${OUT} (${episodes.length} episodes, ${payload.allQuotedSketchTitles.length} quoted sketch titles)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
