#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./load-env.mjs";

const overridesPath = path.join(ROOT, "scripts", "overrides.json");
const wiki = JSON.parse(
  fs.readFileSync(path.join(ROOT, "raw", "wikipedia_episodes.json"), "utf8"),
);
const eps = wiki.episodes || wiki;
const o = JSON.parse(fs.readFileSync(overridesPath, "utf8"));

function find(...frags) {
  for (const frag of frags) {
    const f = frag.toLowerCase();
    const hit = eps.find(
      (e) =>
        (e.title || "").toLowerCase().includes(f) ||
        (e.shortSummary || "").toLowerCase().includes(f) ||
        (e.quotedSketchTitles || []).some((t) => t.toLowerCase().includes(f)),
    );
    if (hit) return hit;
  }
  return null;
}

const adds = [
  ["b8TJBr00cuE", "Bros Do It Together", ["bros do it", "bros"]],
  ["AKebtRtu6YU", "Fronthand Backhand", ["fronthand", "backhand"]],
  ["-upqDjjtRzE", "Prepare for Turbulence", ["turbulence"]],
  ["wQDklcWKzRA", "Quackadilly Goes Too Far", ["quackadilly", "quack"]],
  ["BYMcpl3Ikq8", "Its Hard to Dump Someone", ["dump someone", "dump"]],
  ["M8kcjRrroOE", "Getaway Driver", ["getaway"]],
  ["McKiGAkzza4", "Most Wanted Terries", ["terrie"]],
  ["DMxwU1ZYcRA", "Identifying the Body", ["identifying the body", "identifying"]],
  ["yOzUVDzdM5E", "Interrupting a Sex Party", ["sex party"]],
  ["vaPYYIFSKPc", "Spoiler-Free Zone", ["spoiler"]],
  ["lxvGKEuJpEk", "Mindblowing Dance Audition", ["dance audition", "audition"]],
  ["wiCvE4xhn7A", "The Invitation", ["invitation"]],
  ["hhCo51aH2Dg", "Paint Titties", ["paint titt", "paint"]],
  ["-NzEPICsEug", "Hes Got a Gun", ["got a gun"]],
  ["aqsF38j11b0", "Strike Force Eagle 3", ["strike force"]],
  ["y4RliL4xJ-c", "7 Essential Travel Tips", ["travel tip", "travel"]],
  ["4ds0ewPpu7U", "Hold Me Back", ["hold me back"]],
  ["mqPQhwUIyFc", "Fight Prep", ["fight prep"]],
  ["lVqLIohA1UM", "Hold Me Back", ["hold me back"]],
  ["B8orrfIBKdw", "Behind Your Ear", ["behind your ear"]],
];

let added = 0;
for (const [id, title, frags] of adds) {
  if (o[id]) continue;
  const ep = find(...frags);
  if (!ep) {
    console.log("NO MATCH", id, title);
    continue;
  }
  o[id] = {
    season: ep.season,
    episode: ep.inSeason,
    episodeOverall: ep.overall,
    title,
  };
  added += 1;
  console.log(`mapped ${id} -> S${ep.season}E${ep.inSeason} ${ep.title}`);
}

fs.writeFileSync(overridesPath, JSON.stringify(o, null, 2));
console.log(`Added ${added}. Overrides now ${Object.keys(o).length}`);
