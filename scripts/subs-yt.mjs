#!/usr/bin/env node
/**
 * Fetch English subtitles via yt-dlp for sketch IDs in src/data/sketches.json.
 * More resilient than youtube-transcript-api for some IPs; still rate-limit carefully.
 * Writes/merges raw/transcripts.json
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { ROOT } from "./load-env.mjs";

const execFileAsync = promisify(execFile);
const SUB_DIR = path.join(ROOT, "raw", "subs");
const OUT = path.join(ROOT, "raw", "transcripts.json");
const SKETCHES = path.join(ROOT, "src", "data", "sketches.json");
const DELAY_MS = 2500;
const MAX = Number(process.env.TRANSCRIPT_MAX || 0) || Infinity;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function loadJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function srtToText(srt) {
  return srt
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => {
      if (!line.trim()) return false;
      if (/^\d+$/.test(line.trim())) return false;
      if (/^\d{2}:\d{2}:\d{2}/.test(line.trim())) return false;
      return true;
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchOne(id) {
  const outTpl = path.join(SUB_DIR, `${id}.%(ext)s`);
  try {
    await execFileAsync(
      "yt-dlp",
      [
        "--skip-download",
        "--write-auto-subs",
        "--write-subs",
        "--sub-langs",
        "en.*,en",
        "--convert-subs",
        "srt",
        "--sleep-requests",
        "1",
        "-o",
        outTpl,
        `https://www.youtube.com/watch?v=${id}`,
      ],
      { maxBuffer: 20 * 1024 * 1024, windowsHide: true },
    );
  } catch {
    return null;
  }
  const files = fs
    .readdirSync(SUB_DIR)
    .filter((f) => f.startsWith(id) && f.endsWith(".srt"));
  if (!files.length) return null;
  const text = srtToText(fs.readFileSync(path.join(SUB_DIR, files[0]), "utf8"));
  return text || null;
}

async function main() {
  fs.mkdirSync(SUB_DIR, { recursive: true });
  const sketches = loadJson(SKETCHES, []);
  const cache = loadJson(OUT, {}) || {};
  const ids = sketches.map((s) => s.id).filter((id) => !(id in cache));
  console.log(`Need transcripts for ${ids.length}/${sketches.length} sketches (cache ${Object.keys(cache).length})`);

  let done = 0;
  for (const id of ids) {
    if (done >= MAX) break;
    process.stdout.write(`[${done + 1}/${Math.min(ids.length, MAX)}] ${id}… `);
    const text = await fetchOne(id);
    cache[id] = text;
    fs.writeFileSync(OUT, JSON.stringify(cache, null, 2));
    console.log(text ? `${text.length} chars` : "none");
    done += 1;
    await sleep(DELAY_MS);
  }
  const ok = Object.values(cache).filter(Boolean).length;
  console.log(`Done. Cache ${Object.keys(cache).length} entries, ${ok} with text.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
