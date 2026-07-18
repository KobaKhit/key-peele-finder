#!/usr/bin/env node
/**
 * Collect Key & Peele YouTube uploads via yt-dlp.
 * 1) Flat playlist dump → raw/channel_dump.json + raw/ids.json
 * 2) Richer per-video info-json → raw/info/<id>.info.json (resumable)
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { ROOT } from "./load-env.mjs";

const execFileAsync = promisify(execFile);

const PLAYLIST_URL =
  "https://www.youtube.com/playlist?list=UUdN4aXTrHAtfgbVG9HjBmxQ";
const RAW = path.join(ROOT, "raw");
const INFO_DIR = path.join(RAW, "info");
const DUMP_PATH = path.join(RAW, "channel_dump.json");
const IDS_PATH = path.join(RAW, "ids.json");
const BATCH_SIZE = 25;

function ensureDirs() {
  fs.mkdirSync(INFO_DIR, { recursive: true });
  fs.mkdirSync(path.join(RAW, "imdb"), { recursive: true });
  fs.mkdirSync(path.join(RAW, "omdb"), { recursive: true });
}

async function runYtDlp(args, opts = {}) {
  const { stdout, stderr } = await execFileAsync("yt-dlp", args, {
    maxBuffer: 256 * 1024 * 1024,
    encoding: "utf8",
    windowsHide: true,
    ...opts,
  });
  if (stderr && /ERROR/i.test(stderr)) {
    console.warn(stderr.slice(0, 2000));
  }
  return { stdout, stderr };
}

function extractIds(dump) {
  const entries = dump.entries || [];
  const ids = [];
  for (const e of entries) {
    const id = e?.id || e?.url;
    if (id && typeof id === "string" && !id.includes("http")) {
      ids.push(id);
    } else if (e?.url && /[?&]v=([\w-]{11})/.test(e.url)) {
      ids.push(RegExp.$1);
    } else if (typeof e?.url === "string" && /^[\w-]{11}$/.test(e.url)) {
      ids.push(e.url);
    }
  }
  return [...new Set(ids)];
}

async function flatDump() {
  if (fs.existsSync(DUMP_PATH) && fs.existsSync(IDS_PATH)) {
    const ids = JSON.parse(fs.readFileSync(IDS_PATH, "utf8"));
    console.log(`Skipping flat dump (${ids.length} ids already in raw/ids.json)`);
    return ids;
  }

  console.log("Fetching flat playlist dump…");
  const { stdout } = await runYtDlp([
    "--flat-playlist",
    "--dump-single-json",
    PLAYLIST_URL,
  ]);
  fs.writeFileSync(DUMP_PATH, stdout);
  const dump = JSON.parse(stdout);
  const ids = extractIds(dump);
  fs.writeFileSync(IDS_PATH, JSON.stringify(ids, null, 2));
  console.log(`Wrote ${DUMP_PATH} and ${IDS_PATH} (${ids.length} videos)`);
  return ids;
}

function infoPath(id) {
  return path.join(INFO_DIR, `${id}.info.json`);
}

async function fetchMissingInfo(ids) {
  const missing = ids.filter((id) => !fs.existsSync(infoPath(id)));
  if (missing.length === 0) {
    console.log(`All ${ids.length} info-json files present — nothing to fetch`);
    return;
  }

  console.log(`Fetching info-json for ${missing.length}/${ids.length} videos…`);

  // Prefer one playlist call when most are missing (faster first pass)
  const missingRatio = missing.length / ids.length;
  if (missingRatio > 0.5) {
    console.log("Most files missing — batch playlist info dump…");
    await runYtDlp([
      "--skip-download",
      "--write-info-json",
      "--sleep-requests",
      "1",
      "--no-overwrites",
      "-o",
      path.join(INFO_DIR, "%(id)s.%(ext)s"),
      PLAYLIST_URL,
    ]);
  }

  const stillMissing = ids.filter((id) => !fs.existsSync(infoPath(id)));
  if (stillMissing.length === 0) {
    console.log("Playlist info dump complete");
    return;
  }

  console.log(`Fetching ${stillMissing.length} remaining videos individually…`);
  for (let i = 0; i < stillMissing.length; i += BATCH_SIZE) {
    const batch = stillMissing.slice(i, i + BATCH_SIZE);
    const urls = batch.map((id) => `https://www.youtube.com/watch?v=${id}`);
    console.log(
      `  batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} videos (${i + 1}–${i + batch.length})`,
    );
    try {
      await runYtDlp([
        "--skip-download",
        "--write-info-json",
        "--sleep-requests",
        "1",
        "--no-overwrites",
        "-o",
        path.join(INFO_DIR, "%(id)s.%(ext)s"),
        ...urls,
      ]);
    } catch (err) {
      console.warn(`  batch error (continuing): ${err.message}`);
    }
  }

  const done = ids.filter((id) => fs.existsSync(infoPath(id))).length;
  console.log(`Info-json present for ${done}/${ids.length} videos`);
}

async function main() {
  ensureDirs();
  const ids = await flatDump();
  // Refresh ids from dump if dump exists but we skipped
  if (!ids.length && fs.existsSync(DUMP_PATH)) {
    const dump = JSON.parse(fs.readFileSync(DUMP_PATH, "utf8"));
    const extracted = extractIds(dump);
    fs.writeFileSync(IDS_PATH, JSON.stringify(extracted, null, 2));
    await fetchMissingInfo(extracted);
  } else {
    await fetchMissingInfo(ids);
  }
  console.log("collect.mjs done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
