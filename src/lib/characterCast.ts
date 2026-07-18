/** Iconic K&P characters for Concierge debates. Avatars = YouTube thumbs from their sketch. */
export type CastMember = {
  id: string;
  name: string;
  youtubeId: string;
  vibe: string;
};

export const CAST_ROSTER: CastMember[] = [
  {
    id: 'mr-garvey',
    name: 'Mr. Garvey',
    youtubeId: 'OQaLic5SE_I',
    vibe: 'stern substitute teacher who mispronounces names',
  },
  {
    id: 'luther',
    name: 'Luther',
    youtubeId: '-qv7k2_lc0M',
    vibe: "Obama's anger translator — loud, blunt, furious",
  },
  {
    id: 'obama',
    name: 'Obama',
    youtubeId: 'eixQIBeyob4',
    vibe: 'calm, measured presidential delivery',
  },
  {
    id: 'hingle',
    name: 'Hingle McCringleberry',
    youtubeId: 'FA6ux8D5nUM',
    vibe: 'absurd football-name energy, celebratory',
  },
  {
    id: 'meegan',
    name: 'Meegan',
    youtubeId: '9Ul6SFi5QJs',
    vibe: 'valley-girl Meegan energy',
  },
  {
    id: 'andre',
    name: 'André',
    youtubeId: '9Ul6SFi5QJs',
    vibe: 'overprotective boyfriend who stands up for Meegan',
  },
  {
    id: 'continental',
    name: 'Continental Breakfast Guy',
    youtubeId: 'yPhLlniGGVs',
    vibe: 'weirdly intense about continental breakfast',
  },
  {
    id: 'slap-ass',
    name: 'Slap-Ass',
    youtubeId: '72rNAVAI9RQ',
    vibe: 'recovering slap-ass addict, group-therapy vibes',
  },
  {
    id: 'valets',
    name: 'The Valets',
    youtubeId: 'qQrYjOU6qMw',
    vibe: 'celebrity-obsessed hotel valets talking over each other',
  },
  {
    id: 'wendell',
    name: 'Wendell',
    youtubeId: '-crCdw5c1oc',
    vibe: 'earnest kid who wants his Superman bed fixed',
  },
  {
    id: 'aaron',
    name: 'A-A-Ron',
    youtubeId: 'OQaLic5SE_I',
    vibe: 'classroom kid whose name gets mangled',
  },
  {
    id: 'ice-t',
    name: 'Ice-T Puppy',
    youtubeId: 'Xeh9YlRH688',
    vibe: 'Ice-T as a puppy narrator — street-hard soft',
  },
];

export function castAvatarUrl(youtubeId: string): string {
  return `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
}

/** Pick 2–3 distinct cast members at random. */
export function pickDebateCast(count = 0): CastMember[] {
  const n = count || 2 + Math.floor(Math.random() * 2); // 2 or 3
  const pool = [...CAST_ROSTER];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(n, pool.length));
}

/** Reuse an existing session cast (match roster by name when possible). */
export function resolveCast(
  members: { name: string; youtubeId?: string; vibe?: string }[],
): CastMember[] {
  return members.map((m) => {
    const found = CAST_ROSTER.find(
      (c) => c.name.toLowerCase() === m.name.toLowerCase(),
    );
    if (found) return found;
    return {
      id: m.name.toLowerCase().replace(/\s+/g, '-'),
      name: m.name,
      youtubeId: m.youtubeId || 'OQaLic5SE_I',
      vibe: m.vibe || 'Key & Peele character',
    };
  });
}
