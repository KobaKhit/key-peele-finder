import { castAvatarUrl, type CastMember } from './characterCast';

export type ParsedSpeech = {
  speaker: string;
  avatar: string;
  text: string;
};

export type ParsedDebate = {
  speeches: ParsedSpeech[];
  answer: string;
  /** True while the open speech/answer section is still incomplete */
  pending: boolean;
};

type CastLike = { name: string; youtubeId?: string; avatar?: string };

function avatarMap(cast: CastLike[]): Map<string, string> {
  return new Map(
    cast.map((c) => [
      c.name.toLowerCase(),
      c.avatar || (c.youtubeId ? castAvatarUrl(c.youtubeId) : ''),
    ]),
  );
}

function resolveAvatar(name: string, map: Map<string, string>, cast: CastLike[]): string {
  const hit = map.get(name.toLowerCase());
  if (hit) return hit;
  // Fuzzy: model may shorten names
  for (const [k, v] of map) {
    if (k.includes(name.toLowerCase()) || name.toLowerCase().includes(k)) return v;
  }
  return cast[0]?.avatar || (cast[0]?.youtubeId ? castAvatarUrl(cast[0].youtubeId) : '');
}

/** Normalize common model tag variants into canonical markers. */
export function normalizeDebateTags(raw: string): string {
  return raw
    .replace(/<{2,3}\s*SPEAKER\s*:\s*([^>\n]+?)\s*>{2,3}/gi, (_, name) => `<<<SPEAKER:${String(name).trim()}>>>`)
    .replace(/<{2,3}\s*ANSWER\s*>{2,3}/gi, '<<<ANSWER>>>');
}

/**
 * Parse a (possibly incomplete) debate transcript into per-character messages + verdict.
 * Safe to call on every streamed chunk.
 */
export function parseDebateDocument(raw: string, cast: CastLike[]): ParsedDebate {
  const text = normalizeDebateTags(raw);
  const map = avatarMap(cast);
  const speeches: ParsedSpeech[] = [];
  let answer = '';
  let pending = false;

  const re = /<<<SPEAKER:([^>]+)>>>|<<<ANSWER>>>/g;
  const matches = [...text.matchAll(re)];

  if (matches.length === 0) {
    // No tags yet — if cast exists and we have text, show as staging buffer on first cast member
    if (text.trim() && cast.length > 0) {
      return {
        speeches: [
          {
            speaker: cast[0].name,
            avatar: resolveAvatar(cast[0].name, map, cast),
            text: text.trimStart(),
          },
        ],
        answer: '',
        pending: true,
      };
    }
    return { speeches: [], answer: text, pending: Boolean(text) };
  }

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const nextStart = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const body = text.slice(end, nextStart);

    if (m[0].toUpperCase().startsWith('<<<ANSWER')) {
      answer += body;
    } else {
      const speaker = (m[1] || '').trim();
      speeches.push({
        speaker,
        avatar: resolveAvatar(speaker, map, cast),
        text: body.replace(/^\s+/, ''),
      });
    }
  }

  // Drop empty trailing speech only if a newer tag already opened (keep last while streaming)
  const lastTag = matches[matches.length - 1][0].toUpperCase();
  pending = !lastTag.startsWith('<<<ANSWER') || !answer.trim();

  // Trim completed speech bodies; keep trailing speech's trailing whitespace less aggressive while pending
  const cleaned = speeches
    .map((s, i) => {
      // Strip any leaked tags that somehow remained in body text
      let body = s.text.replace(/<<<SPEAKER:[^>]+>>>/gi, '').replace(/<<<ANSWER>>>/gi, '');
      body =
        i === speeches.length - 1 && pending && !answer
          ? body
          : body.trim();
      return { ...s, text: body };
    })
    .filter((s, i) => s.text.length > 0 || (i === speeches.length - 1 && pending && !answer));

  // One message per speaker at most (keep first; drop later repeats)
  const seen = new Set<string>();
  const unique: ParsedSpeech[] = [];
  for (const s of cleaned) {
    const key = s.speaker.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(s);
  }

  return {
    speeches: unique,
    answer: answer.replace(/^\s+/, '').replace(/<<<SPEAKER:[^>]+>>>/gi, '').trimStart(),
    pending,
  };
}

/** Incremental parser used on the server for structured SSE (optional). */
export class DebateParser {
  private raw = '';
  private cast: CastMember[];

  constructor(cast: CastMember[]) {
    this.cast = cast;
  }

  push(chunk: string): string {
    this.raw += chunk;
    return this.raw;
  }

  snapshot(): ParsedDebate {
    return parseDebateDocument(this.raw, this.cast);
  }

  getRaw(): string {
    return this.raw;
  }
}
