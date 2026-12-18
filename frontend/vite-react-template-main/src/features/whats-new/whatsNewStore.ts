import { useSyncExternalStore } from 'react';
import { MAX_RELEASES_SHOWN, RELEASES, type WhatsNewRelease } from './releases';

/**
 * Merkt sich im localStorage, welche Neuigkeiten dieses Gerät schon gezeigt hat.
 *
 * Fehlt der Eintrag ganz, war die App auf diesem Gerät noch nie mit dieser Funktion offen. Dann gilt:
 * Wer gerade die Einführungstour bekommt (neu registriert), braucht keine Neuigkeiten, alles gilt als
 * gesehen. Alle anderen (bisherige Nutzer, neues Gerät) sehen die letzten Neuigkeiten einmal.
 */

export const WHATS_NEW_STORAGE_KEY = 'bms-whats-new';

type StoredState = { seen: string[] };

const readSeen = (): string[] | null => {
  try {
    const raw = window.localStorage.getItem(WHATS_NEW_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return Array.isArray(parsed.seen) ? parsed.seen.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return null;
  }
};

const writeSeen = (seen: string[]) => {
  try {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, JSON.stringify({ seen } satisfies StoredState));
  } catch {
    // Privater Modus: Popup kommt dann eben beim nächsten Öffnen wieder.
  }
};

/** Neuigkeiten, die dieses Gerät noch nicht gezeigt hat (neueste zuerst, gekürzt). */
export const getUnseenReleases = (releases: WhatsNewRelease[] = RELEASES): WhatsNewRelease[] => {
  const seen = new Set(readSeen() ?? []);
  return releases.filter((release) => !seen.has(release.id)).slice(0, MAX_RELEASES_SHOWN);
};

export const hasWhatsNewState = () => readSeen() !== null;

/** Alle aktuellen Neuigkeiten als gesehen merken. Ältere, inzwischen entfernte IDs werden mit aufgeräumt. */
export const markAllWhatsNewSeen = (releases: WhatsNewRelease[] = RELEASES) => {
  writeSeen(releases.map((release) => release.id));
};

/* Manuell öffnen (Einstellungen): kleiner Store wie beim Hilfe-Chat. */
let manualOpen = false;
const listeners = new Set<() => void>();
const setManualOpen = (value: boolean) => {
  if (manualOpen === value) {
    return;
  }
  manualOpen = value;
  listeners.forEach((listener) => listener());
};

export const openWhatsNew = () => setManualOpen(true);
export const closeWhatsNew = () => setManualOpen(false);
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getManualOpen = () => manualOpen;
export const useWhatsNewManualOpen = () => useSyncExternalStore(subscribe, getManualOpen, getManualOpen);
