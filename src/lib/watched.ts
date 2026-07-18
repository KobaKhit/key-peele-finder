const STORAGE_KEY = 'kp_watched';
const FAVORITES_KEY = 'kp_favorites';

function getSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(key);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSet(key: string, set: Set<string>): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, JSON.stringify([...set]));
}

export function getWatched(): Set<string> {
  return getSet(STORAGE_KEY);
}

export function markWatched(id: string): void {
  const set = getWatched();
  set.add(id);
  saveSet(STORAGE_KEY, set);
  window.dispatchEvent(new CustomEvent('kp-watched-change'));
}

export function unmarkWatched(id: string): void {
  const set = getWatched();
  set.delete(id);
  saveSet(STORAGE_KEY, set);
  window.dispatchEvent(new CustomEvent('kp-watched-change'));
}

export function isWatched(id: string): boolean {
  return getWatched().has(id);
}

export function watchedCount(): number {
  return getWatched().size;
}

export function getFavorites(): Set<string> {
  return getSet(FAVORITES_KEY);
}

export function toggleFavorite(id: string): boolean {
  const set = getFavorites();
  if (set.has(id)) {
    set.delete(id);
    saveSet(FAVORITES_KEY, set);
    return false;
  }
  set.add(id);
  saveSet(FAVORITES_KEY, set);
  return true;
}

export function isFavorite(id: string): boolean {
  return getFavorites().has(id);
}
