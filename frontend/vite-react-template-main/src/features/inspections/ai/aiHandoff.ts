/**
 * Übergabe vom Anlegen eines Baums an die erste Kontrolle: Die Fotos, die beim Anlegen
 * aufgenommen und als Baumfotos gespeichert wurden, sind in der Kontrolle schon ausgewählt.
 */
const keyFor = (treeId: number) => `bms-ai-handoff-${treeId}`;

export const saveAiHandoff = (treeId: number, imageIds: number[]) => {
  if (imageIds.length === 0) {
    return;
  }
  try {
    sessionStorage.setItem(keyFor(treeId), JSON.stringify({ imageIds }));
  } catch {
    // Speicher voll oder gesperrt: Fotos sind trotzdem am Baum gespeichert.
  }
};

export const loadAiHandoff = (treeId: number): number[] => {
  try {
    const raw = sessionStorage.getItem(keyFor(treeId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const ids = parsed && typeof parsed === 'object' ? (parsed as { imageIds?: unknown }).imageIds : null;
    return Array.isArray(ids) ? ids.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
};

export const clearAiHandoff = (treeId: number) => {
  try {
    sessionStorage.removeItem(keyFor(treeId));
  } catch {
    // egal
  }
};
