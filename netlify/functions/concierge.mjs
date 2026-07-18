import OpenAI from "openai";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { readFileSync } from "fs";
import MiniSearch from "minisearch";

const functionDir = dirname(fileURLToPath(import.meta.url));

const CAST_ROSTER = [
  { id: "mr-garvey", name: "Mr. Garvey", youtubeId: "OQaLic5SE_I", vibe: "stern substitute teacher who mispronounces names" },
  { id: "luther", name: "Luther", youtubeId: "-qv7k2_lc0M", vibe: "Obama's anger translator — loud, blunt, furious" },
  { id: "obama", name: "Obama", youtubeId: "eixQIBeyob4", vibe: "calm, measured presidential delivery" },
  { id: "hingle", name: "Hingle McCringleberry", youtubeId: "FA6ux8D5nUM", vibe: "absurd football-name energy, celebratory" },
  { id: "meegan", name: "Meegan", youtubeId: "9Ul6SFi5QJs", vibe: "valley-girl Meegan energy" },
  { id: "andre", name: "André", youtubeId: "9Ul6SFi5QJs", vibe: "overprotective boyfriend who stands up for Meegan" },
  { id: "continental", name: "Continental Breakfast Guy", youtubeId: "yPhLlniGGVs", vibe: "weirdly intense about continental breakfast" },
  { id: "slap-ass", name: "Slap-Ass", youtubeId: "72rNAVAI9RQ", vibe: "recovering slap-ass addict, group-therapy vibes" },
  { id: "valets", name: "The Valets", youtubeId: "qQrYjOU6qMw", vibe: "celebrity-obsessed hotel valets talking over each other" },
  { id: "wendell", name: "Wendell", youtubeId: "-crCdw5c1oc", vibe: "earnest kid who wants his Superman bed fixed" },
  { id: "aaron", name: "A-A-Ron", youtubeId: "OQaLic5SE_I", vibe: "classroom kid whose name gets mangled" },
  { id: "ice-t", name: "Ice-T Puppy", youtubeId: "Xeh9YlRH688", vibe: "Ice-T as a puppy narrator — street-hard soft" },
];

function castAvatarUrl(youtubeId) {
  return `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
}

function pickDebateCast() {
  const n = 2 + Math.floor(Math.random() * 2);
  const pool = [...CAST_ROSTER];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(n, pool.length));
}

function resolveCast(members) {
  if (!members?.length) return pickDebateCast();
  return members.map((m) => {
    const found = CAST_ROSTER.find(
      (c) => c.name.toLowerCase() === String(m.name || "").toLowerCase(),
    );
    if (found) return found;
    return {
      id: String(m.name || "char").toLowerCase().replace(/\s+/g, "-"),
      name: m.name,
      youtubeId: m.youtubeId || "OQaLic5SE_I",
      vibe: m.vibe || "Key & Peele character",
    };
  });
}

function isSketchLookup(question) {
  const s = String(question || "").toLowerCase().trim();
  if (!s) return false;
  return [
    /\b(find|search|looking for|look up|lookup|remind me|help me find)\b/,
    /\b(what sketch|which sketch|what episode|which episode|what skit|which skit)\b/,
    /\b(the one (where|with|about|from))\b/,
    /\b(sketch|episode|skit)\b/,
    /\b(remember|can't remember|cant remember|can't find|cant find)\b/,
    /\b(youtube|watch it|link to)\b/,
    /\b(who said|quote from|line where)\b/,
    /\b(recommend|suggestion|suggest)\b.*\b(sketch|episode|watch)\b/,
    /\b(sketch|episode)\b.*\b(recommend|suggest)\b/,
  ].some((re) => re.test(s));
}

let sketches = [];
let index = null;

try {
  const sketchPath = join(functionDir, "../../src/data/sketches.json");
  sketches = JSON.parse(readFileSync(sketchPath, "utf-8"));
} catch (e) {
  console.warn("Could not load sketch data:", e.message);
}

function getIndex() {
  if (index) return index;
  index = new MiniSearch({
    idField: "id",
    fields: ["title", "description", "characters", "cameos", "tags", "vibes", "quoteSnippets", "episodeTitle"],
    storeFields: ["id", "title", "slug", "season", "episode", "youtubeId", "thumbnail", "durationSeconds", "characters", "cameos", "tags", "vibes", "airDate", "episodeTitle", "description"],
    extractField: (doc, fieldName) => {
      const val = doc[fieldName];
      if (Array.isArray(val)) return val.join(" ");
      return val ?? "";
    },
  });
  index.addAll(sketches);
  return index;
}

function corsHeaders(origin, contentType = "application/json") {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": contentType,
  };
}

function sse(event) {
  return `data: ${JSON.stringify(event)}\n\n`;
}

const rateBuckets = new Map();
function clientIp(request) {
  const xf = request.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0].trim() || "unknown";
  return (
    request.headers.get("x-nf-client-connection-ip") ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}
function checkRateLimit(key, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b) {
    b = { times: [] };
    rateBuckets.set(key, b);
  }
  b.times = b.times.filter((t) => now - t < windowMs);
  if (b.times.length >= limit) {
    return Math.max(1, Math.ceil((b.times[0] + windowMs - now) / 1000));
  }
  b.times.push(now);
  return null;
}

export default async function handler(request) {
  const origin = request.headers.get("origin") || "*";

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: corsHeaders(origin),
    });
  }

  if (!process.env.OPENROUTER_API_KEY) {
    return new Response(JSON.stringify({ error: "OPENROUTER_API_KEY is not set" }), {
      status: 500,
      headers: corsHeaders(origin),
    });
  }

  const retryAfter = checkRateLimit(`concierge:${clientIp(request)}`);
  if (retryAfter != null) {
    return new Response(
      JSON.stringify({
        error: "Too many requests — slow down a bit and try again.",
        retryAfter,
      }),
      {
        status: 429,
        headers: {
          ...corsHeaders(origin),
          "Retry-After": String(retryAfter),
        },
      },
    );
  }

  try {
    const body = await request.json();
    let { question } = body;
    if (!question || typeof question !== "string") {
      return new Response(JSON.stringify({ error: "Missing question" }), {
        status: 400,
        headers: corsHeaders(origin),
      });
    }
    question = question.trim().slice(0, 500);
    if (!question) {
      return new Response(JSON.stringify({ error: "Missing question" }), {
        status: 400,
        headers: corsHeaders(origin),
      });
    }

    const useCharacters = body?.characters !== false;
    const history = Array.isArray(body?.history)
      ? body.history.slice(-12).map((h) => ({
          role: h.role,
          text: String(h.text || "").slice(0, 800),
        }))
      : [];
    const historyBlock =
      history.length > 0
        ? `Prior group chat (same cast — continue this thread):\n${history
            .map((h) => `${h.role === "user" ? "User" : "Concierge"}: ${h.text}`)
            .join("\n")}\n\n`
        : "";

    const lookup = isSketchLookup(question);
    const idx = getIndex();
    const hitSketches = lookup
      ? idx
          .search(question, { combineWith: "OR", fuzzy: 0.2, prefix: true })
          .slice(0, 6)
          .map((r) => sketches.find((s) => s.id === r.id))
          .filter(Boolean)
      : [];

    const context = hitSketches
      .map(
        (s) =>
          `- "${s.title}" (S${s.season}E${s.episode}): ${s.description || "No description"}. Characters: ${(s.characters || []).join(", ")}. Tags: ${(s.tags || []).join(", ")}. Link: /sketch/${s.slug}`,
      )
      .join("\n");

    const cast = useCharacters
      ? Array.isArray(body?.cast) && body.cast.length > 0
        ? resolveCast(body.cast)
        : pickDebateCast()
      : [];
    const continuing = history.length > 0;
    const client = new OpenAI({
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: process.env.OPENROUTER_API_KEY,
      defaultHeaders: {
        "HTTP-Referer": "https://keypeele.netlify.app",
        "X-Title": "Key & Peele Sketch Finder",
      },
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (ev) => controller.enqueue(encoder.encode(sse(ev)));
        try {
          send({
            type: "meta",
            hits: hitSketches,
            cast: cast.map((c) => ({
              name: c.name,
              youtubeId: c.youtubeId,
              avatar: castAvatarUrl(c.youtubeId),
              vibe: c.vibe,
            })),
            mode: useCharacters ? "debate" : "plain",
          });

          if (!useCharacters) {
            const completion = await client.chat.completions.create({
              model: "z-ai/glm-5.2",
              stream: true,
              messages: [
                {
                  role: "system",
                  content: lookup
                    ? "You are the Sketch Concierge for Key & Peele Sketch Finder. " +
                      "Using ONLY the candidate sketches provided, identify which sketch the user is describing. " +
                      "Name it, note its episode, explain briefly why it matches, and give its site link. " +
                      "If nothing matches, say so and suggest the closest options. Be witty but concise. " +
                      "Never invent sketches. No exclamation points."
                    : "You are a witty Key & Peele–flavored chat companion for the Sketch Concierge. " +
                      "The user is NOT asking you to find a sketch right now — just chat. " +
                      "Be brief, fun, in-universe. Do not recommend or invent sketches unless they clearly ask. No exclamation points.",
                },
                {
                  role: "user",
                  content: lookup
                    ? historyBlock +
                      `User is trying to remember a sketch:\n"${question}"\n\nCandidate sketches:\n${context || "None found."}`
                    : historyBlock + `User message:\n"${question}"`,
                },
              ],
              max_tokens: lookup ? 500 : 350,
              temperature: lookup ? 0.4 : 0.7,
            });
            for await (const chunk of completion) {
              const text = chunk.choices?.[0]?.delta?.content;
              if (text) send({ type: "token", text });
            }
            send({ type: "done" });
            return;
          }

          const castLines = cast.map((c) => `- ${c.name}: ${c.vibe}`).join("\n");
          const nameList = cast.map((c) => c.name).join(" | ");
          const systemPrompt = lookup
            ? "You run a Key & Peele group chat help desk. " +
              (continuing
                ? "This is a CONTINUATION of the same group chat with the SAME cast — do not introduce new characters. "
                : "Start a group chat with the cast provided. ") +
              "The user is SEARCHING for a sketch. Each cast member sends EXACTLY ONE short chat message this turn, then the Concierge delivers the factual find. " +
              "Do NOT repeat a speaker within this turn. Stay in character. Never invent sketches — ONLY use the candidate list for facts. No exclamation points.\n\n" +
              "CRITICAL FORMAT — each speaker once, then the answer:\n" +
              "<<<SPEAKER:Exact Name>>>\n" +
              "1–2 sentences in that character's voice\n" +
              `(use each of these names exactly once, in any order: ${nameList})\n` +
              "<<<ANSWER>>>\n" +
              "Factual reply: sketch name, episode, why it matches, and /sketch/... link."
            : "You run a Key & Peele group chat. " +
              (continuing
                ? "This is a CONTINUATION of the same group chat with the SAME cast — do not introduce new characters. "
                : "Start a group chat with the cast provided. ") +
              "The user is just CHATTING — they are NOT asking you to find or recommend a sketch. " +
              "Each cast member sends EXACTLY ONE short chat message reacting to the user, in character. Banter is fine. " +
              "Do NOT recommend sketches, episode numbers, or /sketch/ links. Do NOT invent sketches. No exclamation points.\n\n" +
              "CRITICAL FORMAT — speakers only, NO answer block:\n" +
              "<<<SPEAKER:Exact Name>>>\n" +
              "1–2 sentences as a chat message in that character's voice\n" +
              `(use each of these names exactly once, in any order: ${nameList})\n` +
              "Do not output <<<ANSWER>>> at all.";

          const userContent = lookup
            ? historyBlock +
              `New user question (sketch search):\n"${question}"\n\n` +
              `Cast vibes:\n${castLines}\n\n` +
              `Candidate sketches:\n${context || "None found."}`
            : historyBlock +
              `New user message (casual chat — no sketch lookup):\n"${question}"\n\n` +
              `Cast vibes:\n${castLines}`;

          const completion = await client.chat.completions.create({
            model: "z-ai/glm-5.2",
            stream: true,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userContent },
            ],
            max_tokens: lookup ? 1100 : 700,
            temperature: lookup ? 0.85 : 0.9,
          });

          for await (const chunk of completion) {
            const text = chunk.choices?.[0]?.delta?.content;
            if (text) send({ type: "token", text });
          }
          send({ type: "done" });
        } catch (e) {
          send({ type: "error", message: e.message || "Stream failed" });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...corsHeaders(origin, "text/event-stream; charset=utf-8"),
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (e) {
    console.error("Concierge error:", e);
    return new Response(
      JSON.stringify({ error: "Internal server error", detail: e.message }),
      { status: 500, headers: corsHeaders(origin) },
    );
  }
}
