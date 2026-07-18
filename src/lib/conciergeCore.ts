import OpenAI from "openai";
import MiniSearch from "minisearch";
import sketchesData from "../data/sketches.json";
import type { Sketch } from "./types";
import { pickDebateCast, castAvatarUrl, resolveCast, type CastMember } from "./characterCast";
import { parseDebateDocument } from "./debateParse";

const sketches = sketchesData as unknown as Sketch[];
let index: MiniSearch | null = null;

export type ConciergeHistoryItem = { role: "user" | "assistant"; text: string };

export type ConciergeStreamEvent =
  | {
      type: "meta";
      hits: Sketch[];
      cast: { name: string; youtubeId: string; avatar: string; vibe: string }[];
      mode: "debate" | "plain";
    }
  | { type: "token"; text: string }
  | { type: "done" }
  | { type: "error"; message: string };

function getIndex() {
  if (index) return index;
  index = new MiniSearch({
    idField: "id",
    fields: [
      "title",
      "description",
      "characters",
      "cameos",
      "tags",
      "vibes",
      "quoteSnippets",
      "episodeTitle",
    ],
    storeFields: [
      "id",
      "title",
      "slug",
      "season",
      "episode",
      "youtubeId",
      "thumbnail",
      "durationSeconds",
      "characters",
      "cameos",
      "tags",
      "vibes",
      "airDate",
      "episodeTitle",
      "description",
    ],
    extractField: (doc, fieldName) => {
      const val = (doc as Record<string, unknown>)[fieldName];
      if (Array.isArray(val)) return val.join(" ");
      return (val as string) ?? "";
    },
  });
  index.addAll(sketches);
  return index;
}

function findHits(question: string): Sketch[] {
  const idx = getIndex();
  const searchResults = idx.search(question, {
    combineWith: "OR",
    fuzzy: 0.2,
    prefix: true,
  });
  return searchResults
    .slice(0, 6)
    .map((r) => sketches.find((s) => s.id === r.id))
    .filter((s): s is Sketch => Boolean(s));
}

function buildContext(hitSketches: Sketch[]): string {
  return hitSketches
    .map(
      (s) =>
        `- "${s.title}" (S${s.season}E${s.episode}): ${s.description || "No description"}. Characters: ${(s.characters || []).join(", ")}. Tags: ${(s.tags || []).join(", ")}. Link: /sketch/${s.slug}`,
    )
    .join("\n");
}

function makeClient(apiKey: string) {
  return new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    defaultHeaders: {
      "HTTP-Referer": "https://keypeele.netlify.app",
      "X-Title": "Key & Peele Sketch Finder",
    },
  });
}

function serializeCast(cast: CastMember[]) {
  return cast.map((c) => ({
    name: c.name,
    youtubeId: c.youtubeId,
    avatar: castAvatarUrl(c.youtubeId),
    vibe: c.vibe,
  }));
}

/** True when the user is clearly trying to find / identify a sketch. */
export function isSketchLookup(question: string): boolean {
  const s = question.toLowerCase().trim();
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

export async function* streamConcierge(
  question: string,
  apiKey: string,
  opts: {
    characters?: boolean;
    cast?: { name: string; youtubeId?: string; vibe?: string }[];
    history?: ConciergeHistoryItem[];
  } = {},
): AsyncGenerator<ConciergeStreamEvent> {
  const useCharacters = opts.characters !== false;
  const lookup = isSketchLookup(question);
  const hitSketches = lookup ? findHits(question) : [];
  const context = lookup ? buildContext(hitSketches) : "";
  const cast = useCharacters
    ? opts.cast && opts.cast.length > 0
      ? resolveCast(opts.cast)
      : pickDebateCast()
    : [];
  const history = (opts.history || []).slice(-8);

  yield {
    type: "meta",
    hits: hitSketches,
    cast: serializeCast(cast),
    mode: useCharacters ? "debate" : "plain",
  };

  const client = makeClient(apiKey);
  const historyBlock =
    history.length > 0
      ? `Prior group chat (same cast — continue this thread):\n${history
          .map((h) => `${h.role === "user" ? "User" : "Concierge"}: ${h.text}`)
          .join("\n")}\n\n`
      : "";

  try {
    if (!useCharacters) {
      const stream = await client.chat.completions.create({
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

      for await (const chunk of stream) {
        const text = chunk.choices?.[0]?.delta?.content;
        if (text) yield { type: "token", text };
      }
      yield { type: "done" };
      return;
    }

    const castLines = cast.map((c) => `- ${c.name}: ${c.vibe}`).join("\n");
    const nameList = cast.map((c) => c.name).join(" | ");
    const continuing = history.length > 0;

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

    const stream = await client.chat.completions.create({
      model: "z-ai/glm-5.2",
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      max_tokens: lookup ? 1100 : 700,
      temperature: lookup ? 0.85 : 0.9,
    });

    for await (const chunk of stream) {
      const text = chunk.choices?.[0]?.delta?.content;
      if (text) yield { type: "token", text };
    }
    yield { type: "done" };
  } catch (e) {
    yield {
      type: "error",
      message: e instanceof Error ? e.message : "Stream failed",
    };
  }
}

export async function runConcierge(
  question: string,
  apiKey: string,
  opts: { characters?: boolean } = {},
) {
  let raw = "";
  let hits: Sketch[] = [];
  let cast: { name: string; youtubeId: string; avatar: string; vibe: string }[] = [];
  let mode: "debate" | "plain" = "plain";

  for await (const ev of streamConcierge(question, apiKey, opts)) {
    if (ev.type === "meta") {
      hits = ev.hits;
      cast = ev.cast;
      mode = ev.mode;
    }
    if (ev.type === "token") raw += ev.text;
    if (ev.type === "error") throw new Error(ev.message);
  }

  if (mode === "debate") {
    const parsed = parseDebateDocument(raw, cast);
    return { answer: parsed.answer.trim() || raw.trim(), hits };
  }
  return { answer: raw.trim() || "I could not find an answer.", hits };
}

export function toSseChunk(event: ConciergeStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}
