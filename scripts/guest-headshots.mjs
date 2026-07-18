import fs from 'fs';
import eps from '../src/data/episodes.json' with { type: 'json' };

const byName = new Map();
for (const ep of eps) {
  for (const g of ep.episodeGuests || []) {
    if (typeof g === 'object' && g.name && g.nconst && !byName.has(g.name)) {
      byName.set(g.name, g.nconst);
    }
  }
}

const entries = [...byName.entries()];
const out = {};
const endpoint = 'https://query.wikidata.org/sparql';

function chunk(arr, n) {
  const r = [];
  for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n));
  return r;
}

async function fetchBatch(batch) {
  const values = batch.map(([, id]) => `"${id}"`).join(' ');
  const query = `SELECT ?imdb ?image WHERE {
    VALUES ?imdb { ${values} }
    ?person wdt:P345 ?imdb .
    OPTIONAL { ?person wdt:P18 ?image }
  }`;
  const url = `${endpoint}?format=json&query=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'KPSketchFinder/1.0 (fan project)',
      Accept: 'application/sparql-results+json',
    },
  });
  if (!res.ok) throw new Error(`SPARQL ${res.status}`);
  const data = await res.json();
  const byImdb = new Map();
  for (const b of data.results.bindings) {
    if (b.image?.value) byImdb.set(b.imdb.value, b.image.value);
  }
  return byImdb;
}

const batches = chunk(entries, 40);
let found = 0;
for (let i = 0; i < batches.length; i++) {
  process.stdout.write(`batch ${i + 1}/${batches.length}... `);
  try {
    const byImdb = await fetchBatch(batches[i]);
    for (const [name, nconst] of batches[i]) {
      const img = byImdb.get(nconst);
      if (!img) continue;
      const thumb = img.includes('Special:FilePath')
        ? `${img.replace(/^http:/, 'https:')}${img.includes('?') ? '&' : '?'}width=240`
        : img.replace(/^http:/, 'https:');
      out[name] = { nconst, image: thumb };
      found += 1;
    }
    console.log(`ok (+${byImdb.size})`);
  } catch (e) {
    console.log('fail', e instanceof Error ? e.message : e);
  }
  await new Promise((r) => setTimeout(r, 500));
}

fs.writeFileSync(
  new URL('../src/data/guest-headshots.json', import.meta.url),
  JSON.stringify(out, null, 2),
);
console.log(`wrote ${found} of ${entries.length}`);
