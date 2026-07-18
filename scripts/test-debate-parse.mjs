/** Quick sanity check for debateParse (run: node scripts/test-debate-parse.mjs) */
function normalizeDebateTags(raw) {
  return raw
    .replace(/<{2,3}\s*SPEAKER\s*:\s*([^>\n]+?)\s*>{2,3}/gi, (_, name) => `<<<SPEAKER:${String(name).trim()}>>>`)
    .replace(/<{2,3}\s*ANSWER\s*>{2,3}/gi, "<<<ANSWER>>>");
}

function parseDebateDocument(raw, cast) {
  const text = normalizeDebateTags(raw);
  const map = new Map(cast.map((c) => [c.name.toLowerCase(), c.avatar]));
  const speeches = [];
  let answer = "";
  const re = /<<<SPEAKER:([^>]+)>>>|<<<ANSWER>>>/g;
  const matches = [...text.matchAll(re)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const end = (m.index ?? 0) + m[0].length;
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const body = text.slice(end, nextStart);
    if (m[0].toUpperCase().startsWith("<<<ANSWER")) answer += body;
    else {
      const speaker = (m[1] || "").trim();
      speeches.push({
        speaker,
        avatar: map.get(speaker.toLowerCase()) || "",
        text: body.trim(),
      });
    }
  }
  return { speeches: speeches.filter((s) => s.text), answer: answer.trim() };
}

const cast = [
  { name: "Obama", avatar: "a" },
  { name: "Ice-T Puppy", avatar: "b" },
  { name: "Meegan", avatar: "c" },
];

const raw = `<<<SPEAKER:Obama>>>
Looking for hitler phil.
<<<SPEAKER:Ice-T Puppy>>>
Yo yo, hold up.
<<<SPEAKER:Meegan>>>
um, like, no.
<<<SPEAKER:Obama>>>
Consensus.
<<<ANSWER>>>
The sketch is X.`;

const p = parseDebateDocument(raw, cast);
console.log(p.speeches.map((s) => `${s.speaker}: ${s.text}`).join("\n"));
console.log("ANSWER:", p.answer);
console.log("count", p.speeches.length);
