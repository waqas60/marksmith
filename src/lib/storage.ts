import type { SavedSession } from '../types';

const STORAGE_KEY = 'marksmith_sessions_v1';
const MAX_SESSIONS = 12;

export function loadSavedSessions(): SavedSession[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessionLocally(session: SavedSession): SavedSession[] {
  const current = loadSavedSessions().filter((s) => s.id !== session.id);
  // Keep lightweight record (never persist large raw audio or excess images)
  const next = [session, ...current].slice(0, MAX_SESSIONS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Gracefully ignore storage quota issues
  }
  return next;
}

export function deleteSavedSession(id: string): SavedSession[] {
  const next = loadSavedSessions().filter((s) => s.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
