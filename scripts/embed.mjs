#!/usr/bin/env node
/**
 * Precompute all-MiniLM-L6-v2 embeddings → src/data/embeddings.json
 */
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "@huggingface/transformers";
import { ROOT } from "./load-env.mjs";

const SKETCHES_PATH = path.join(ROOT, "src", "data", "sketches.json");
const OUT_PATH = path.join(ROOT, "src", "data", "embeddings.json");

async function main() {
  const sketches = JSON.parse(fs.readFileSync(SKETCHES_PATH, "utf8"));
  if (!Array.isArray(sketches) || sketches.length === 0) {
    console.log("No sketches yet — writing empty embeddings.json");
    fs.writeFileSync(OUT_PATH, "[]\n");
    return;
  }

  console.log(`Loading Xenova/all-MiniLM-L6-v2 for ${sketches.length} sketches…`);
  const extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");

  const out = [];
  for (let i = 0; i < sketches.length; i++) {
    const s = sketches[i];
    const text = [
      s.title,
      s.description,
      (s.tags || []).join(" "),
      (s.characters || []).join(" "),
      (s.vibes || []).join(" "),
      s.episodeTitle || "",
    ]
      .filter(Boolean)
      .join(". ");

    const result = await extractor(text, { pooling: "mean", normalize: true });
    out.push({ id: s.id, vector: Array.from(result.data) });

    if ((i + 1) % 25 === 0 || i === sketches.length - 1) {
      console.log(`  embedded ${i + 1}/${sketches.length}`);
    }
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(out));
  console.log(`Wrote ${OUT_PATH} (${out.length} vectors, 384-d)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
