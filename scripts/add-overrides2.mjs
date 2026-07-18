#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = path.join(root, "scripts", "overrides.json");
const o = JSON.parse(fs.readFileSync(p, "utf8"));

const adds = {
  "4ds0ewPpu7U": { season: 1, episode: 8, episodeOverall: 8, title: "Hold Me Back" },
  lVqLIohA1UM: { season: 1, episode: 8, episodeOverall: 8, title: "Hold Me Back" },
  aqsF38j11b0: { season: 4, episode: 7, episodeOverall: 38, title: "Strike Force Eagle 3" },
  M8kcjRrroOE: { season: 1, episode: 5, episodeOverall: 5, title: "Getaway Driver" },
  b8TJBr00cuE: { season: 3, episode: 6, episodeOverall: 24, title: "Bros" },
  AKebtRtu6YU: { season: 2, episode: 7, episodeOverall: 15, title: "Fronthand Backhand" },
  wiCvE4xhn7A: { season: 4, episode: 4, episodeOverall: 35, title: "The Invitation" },
  mqPQhwUIyFc: { season: 1, episode: 1, episodeOverall: 1, title: "Fight Prep" },
  B8orrfIBKdw: { season: 3, episode: 2, episodeOverall: 20, title: "Behind Your Ear" },
  "-NzEPICsEug": { season: 2, episode: 10, episodeOverall: 18, title: "Hes Got a Gun" },
  McKiGAkzza4: { season: 3, episode: 10, episodeOverall: 28, title: "Most Wanted Terries" },
  DMxwU1ZYcRA: { season: 4, episode: 9, episodeOverall: 40, title: "Identifying the Body" },
  yOzUVDzdM5E: { season: 5, episode: 4, episodeOverall: 46, title: "Interrupting a Sex Party" },
  "-upqDjjtRzE": { season: 5, episode: 2, episodeOverall: 44, title: "Prepare for Turbulence" },
  wQDklcWKzRA: { season: 3, episode: 3, episodeOverall: 21, title: "Quackadilly" },
  BYMcpl3Ikq8: { season: 4, episode: 6, episodeOverall: 37, title: "Its Hard to Dump Someone" },
  lxvGKEuJpEk: { season: 5, episode: 8, episodeOverall: 50, title: "Dance Audition" },
};

let n = 0;
for (const [k, v] of Object.entries(adds)) {
  if (!o[k]) {
    o[k] = v;
    n += 1;
  }
}
fs.writeFileSync(p, JSON.stringify(o, null, 2));
console.log(`added ${n}, total ${Object.keys(o).length}`);
