import type { Embedding, Sketch } from './types';

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export function moreLikeThis(
  sketchId: string,
  embeddings: Embedding[],
  sketches: Sketch[],
  topK = 5
): Sketch[] {
  const target = embeddings.find((e) => e.id === sketchId);
  if (!target) return [];

  const scores = embeddings
    .filter((e) => e.id !== sketchId)
    .map((e) => ({ id: e.id, score: cosineSimilarity(target.vector, e.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const sketchMap = new Map(sketches.map((s) => [s.id, s]));
  return scores.map((s) => sketchMap.get(s.id)).filter(Boolean) as Sketch[];
}

export function semanticSearch(
  queryVector: number[],
  embeddings: Embedding[],
  sketches: Sketch[],
  topK = 10
): Sketch[] {
  if (queryVector.length === 0 || embeddings.length === 0) return [];

  const scores = embeddings
    .map((e) => ({ id: e.id, score: cosineSimilarity(queryVector, e.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const sketchMap = new Map(sketches.map((s) => [s.id, s]));
  return scores.map((s) => sketchMap.get(s.id)).filter(Boolean) as Sketch[];
}
