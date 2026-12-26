import type { SavedSubmission } from '../types';

const STORAGE_KEY = 'marksmith_submissions_v2';
const MAX_ITEMS = 12;

export function loadSavedSubmissions(): SavedSubmission[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSubmissionLocally(sub: SavedSubmission): SavedSubmission[] {
  const current = loadSavedSubmissions().filter((s) => s.id !== sub.id);
  const next = [sub, ...current].slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Gracefully skip if quota exceeded
  }
  return next;
}

export function deleteSavedSubmission(id: string): SavedSubmission[] {
  const next = loadSavedSubmissions().filter((s) => s.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
