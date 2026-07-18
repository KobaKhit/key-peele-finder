#!/usr/bin/env node
/**
 * Rebuild tags / characters / vibes on sketches.json without a full re-enrich.
 *
 * Root cause: YT descriptions append channel boilerplate naming Wendell,
 * East/West Bowl, and Obama's Anger Translator — so keyword matching on the
 * full description tagged nearly every sketch with sports/politics + those chars.
 *
 * Match against title + sketch blurb only (boilerplate stripped). Prefer full
 * description from raw/info when available.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./load-env.mjs";

const DATA = path.join(ROOT, "src", "data", "sketches.json");
const INFO_DIR = path.join(ROOT, "raw", "info");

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
  { re: /phone\s*call|phone\s*voice|code\s*switch|talking\s*white/i, chars: ["Phone Call"] },
];

const TAG_HINTS = [
  { re: /\bschool\b|teacher|classroom|roll\s*call|substitute|wizard\s*school|hogwarts/i, tags: ["school"] },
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

function attach(hints, key, title, description) {
  const hay = matchHaystack(title, description);
  const set = new Set();
  for (const row of hints) {
    if (row.re.test(hay)) row[key].forEach((v) => set.add(v));
  }
  return [...set];
}

function loadFullDescription(youtubeId, fallback) {
  const p = path.join(INFO_DIR, `${youtubeId}.info.json`);
  if (!fs.existsSync(p)) return fallback || "";
  try {
    const info = JSON.parse(fs.readFileSync(p, "utf8"));
    return info.description || fallback || "";
  } catch {
    return fallback || "";
  }
}

function countField(sketches, field) {
  const counts = {};
  for (const s of sketches) {
    for (const v of s[field] || []) counts[v] = (counts[v] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

const sketches = JSON.parse(fs.readFileSync(DATA, "utf8"));

let withChars = 0;
for (const s of sketches) {
  const desc = loadFullDescription(s.youtubeId || s.id, s.description);
  s.characters = attach(CHARACTER_HINTS, "chars", s.title, desc);
  s.tags = attach(TAG_HINTS, "tags", s.title, desc);
  const vibes = attach(VIBE_HINTS, "vibes", s.title, desc);
  s.vibes = vibes.length ? vibes : ["classic"];
  if (s.characters.length) withChars += 1;
}

fs.writeFileSync(DATA, JSON.stringify(sketches, null, 2));

console.log(`Updated ${sketches.length} sketches → ${DATA}`);
console.log(`Sketches with ≥1 character: ${withChars}`);
console.log("Tags:", countField(sketches, "tags").slice(0, 20));
console.log("Top characters:", countField(sketches, "characters").slice(0, 20));
console.log("Vibes:", countField(sketches, "vibes"));
