import { API_BASE_URL } from '@/shared/config/appConfig';
import { authFetch } from '@/shared/lib/auth';
import { appendImages, asRecord, postAiForm, strings } from '@/features/inspections/ai/aiSuggestion';
import { primeTreeImageCache } from '@/features/trees/utils/treeImageCache';

/** Antwort von POST /api/TreeSuggestions/Analyze (vom ai-service durchgereicht). */
export type TreeAiSuggestion = {
  species: string | null;
  speciesCertainty: string;
  number: number | null;
  treeSizeMeters: number | null;
  treeSizeEstimated: boolean;
  crownDiameterMeters: number | null;
  crownDiameterEstimated: boolean;
  numberOfTrunks: number | null;
  trunkDiametersCm: number[];
  trafficSafetyExpectation: string | null;
};
export type TreeAiResponse = { model: string; suggestion: TreeAiSuggestion; hints: string[] };

export const TRAFFIC_SAFETY_OPTIONS = ['Keine', 'Höher', 'Niedriger'] as const;

const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

export const normalizeTreeResponse = (raw: unknown): TreeAiResponse => {
  const data = asRecord(raw);
  const s = asRecord(data.suggestion);
  const traffic = typeof s.trafficSafetyExpectation === 'string' ? s.trafficSafetyExpectation : null;
  return {
    model: typeof data.model === 'string' ? data.model : '',
    hints: strings(data.hints),
    suggestion: {
      species: typeof s.species === 'string' && s.species.trim() ? s.species.trim() : null,
      speciesCertainty: typeof s.speciesCertainty === 'string' ? s.speciesCertainty : 'unklar',
      number: num(s.number),
      treeSizeMeters: num(s.treeSizeMeters),
      treeSizeEstimated: s.treeSizeEstimated === true,
      crownDiameterMeters: num(s.crownDiameterMeters),
      crownDiameterEstimated: s.crownDiameterEstimated === true,
      numberOfTrunks: num(s.numberOfTrunks),
      trunkDiametersCm: Array.isArray(s.trunkDiametersCm)
        ? s.trunkDiametersCm.map(num).filter((v): v is number => v !== null).slice(0, 3)
        : [],
      trafficSafetyExpectation:
        traffic && (TRAFFIC_SAFETY_OPTIONS as readonly string[]).includes(traffic) ? traffic : null,
    },
  };
};

export const requestTreeSuggestion = async (params: {
  greenAreaId: number;
  transcript: string;
  images: Blob[];
}): Promise<TreeAiResponse> => {
  const body = new FormData();
  body.append('GreenAreaId', String(params.greenAreaId));
  body.append('Transcript', params.transcript);
  appendImages(body, params.images);
  return normalizeTreeResponse(await postAiForm('/api/TreeSuggestions/Analyze', body));
};

/** Die Felder des Formulars „Baum anlegen“, die die KI vorschlagen kann. */
export type TreeAiFields = {
  number: string;
  species: string;
  treeSizeMeters: string;
  crownDiameterMeters: string;
  numberOfTrunks: string;
  trunkDiameter1: string;
  trunkDiameter2: string;
  trunkDiameter3: string;
  trafficSafetyExpectation: string;
};

/**
 * Übernimmt den Vorschlag. Was die KI nicht beurteilt hat, bleibt wie es ist (z. B. vom
 * zuletzt angelegten Baum vorgeschlagen). Kommen Stammdurchmesser, ersetzen sie alle drei.
 */
export const applyTreeSuggestion = <T extends TreeAiFields>(form: T, suggestion: TreeAiSuggestion): T => {
  const next = { ...form };
  if (suggestion.species) next.species = suggestion.species;
  if (suggestion.number) next.number = String(suggestion.number);
  if (suggestion.treeSizeMeters) next.treeSizeMeters = String(suggestion.treeSizeMeters);
  if (suggestion.crownDiameterMeters) next.crownDiameterMeters = String(suggestion.crownDiameterMeters);
  if (suggestion.trafficSafetyExpectation) next.trafficSafetyExpectation = suggestion.trafficSafetyExpectation;
  const diameters = suggestion.trunkDiametersCm;
  if (diameters.length > 0) {
    next.trunkDiameter1 = String(diameters[0]);
    next.trunkDiameter2 = diameters[1] ? String(diameters[1]) : '';
    next.trunkDiameter3 = diameters[2] ? String(diameters[2]) : '';
  }
  if (suggestion.numberOfTrunks) {
    next.numberOfTrunks = String(suggestion.numberOfTrunks);
  } else if (diameters.length > 0) {
    next.numberOfTrunks = String(diameters.length);
  }
  return next;
};

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(blob);
  });

/**
 * Speichert die beim Anlegen aufgenommenen Fotos als Baumfotos. Gibt die Ids der gespeicherten
 * Fotos zurück; ein fehlgeschlagenes Foto hält die anderen nicht auf.
 */
export const uploadTreePhotos = async (treeId: number, photos: Blob[]): Promise<{ ids: number[]; failed: number }> => {
  const ids: number[] = [];
  let failed = 0;
  for (const [index, photo] of photos.entries()) {
    try {
      const payload = {
        treeId,
        fileName: `baum-${treeId}-foto-${index + 1}.jpg`,
        contentType: photo.type || 'image/jpeg',
        data: await blobToBase64(photo),
      };
      const response = await authFetch(`${API_BASE_URL}/api/Images/CreateImage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(`status ${response.status}`);
      }
      const created = asRecord(await response.json().catch(() => null));
      if (typeof created.id === 'number') {
        ids.push(created.id);
      }
      if (typeof created.contentUrl === 'string' && created.contentUrl) {
        primeTreeImageCache(created.contentUrl, photo);
      }
    } catch (error) {
      console.error('Error uploading AI tree photo:', error);
      failed += 1;
    }
  }
  return { ids, failed };
};
