import { API_BASE_URL } from '@/shared/config/appConfig';
import { authFetch } from '@/shared/lib/auth';
import { MEASURE_DEADLINE_OPTIONS, VITALITY_OPTIONS, type VitalityOption } from '@/entities/inspection';
import {
  DEVELOPMENTAL_STAGE_OPTIONS,
  type CrownInspectionState,
  type FormFields,
  type StemBaseInspectionState,
  type TrunkInspectionState,
} from '../forms/inspectionFormConfig';

/** Antwort von POST /api/InspectionSuggestions/Analyze (vom ai-service durchgereicht). */
export type AiFinding = { key: string; label: string; description: string; source: 'foto' | 'sprache' | 'beides' };
export type AiAreaSuggestion = { notes: string; findings: AiFinding[] };
export type AiSuggestion = {
  isSafeForTraffic: boolean | null;
  developmentalStage: string | null;
  vitality: string | null;
  description: string;
  newInspectionIntervall: number | null;
  measureDeadline: string | null;
  suggestedMeasures: string[];
  crownInspection: AiAreaSuggestion;
  trunkInspection: AiAreaSuggestion;
  stemBaseInspection: AiAreaSuggestion;
};
export type AiAnalyzeResponse = { model: string; suggestion: AiSuggestion; hints: string[] };

export type AiSections = {
  crown: CrownInspectionState;
  trunk: TrunkInspectionState;
  stemBase: StemBaseInspectionState;
};

export class AiRequestError extends Error {}

export const fetchAiAvailable = async (): Promise<boolean> => {
  try {
    const response = await authFetch(`${API_BASE_URL}/api/InspectionSuggestions/Status`);
    if (!response.ok) {
      return false;
    }
    const data: unknown = await response.json();
    return asRecord(data).available === true;
  } catch {
    return false;
  }
};

/** Schickt ein KI-Formular ans Backend und liefert das JSON zurück oder wirft eine verständliche Meldung. */
export const postAiForm = async (path: string, body: FormData): Promise<unknown> => {
  let response: Response;
  try {
    response = await authFetch(`${API_BASE_URL}${path}`, { method: 'POST', body });
  } catch {
    throw new AiRequestError('Keine Verbindung. Bitte später erneut versuchen.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = asRecord(data).detail;
    if (typeof detail === 'string') {
      throw new AiRequestError(detail);
    }
    throw new AiRequestError(
      response.status === 429 ? 'Zu viele Auswertungen in kurzer Zeit. Bitte kurz warten.' : 'Die KI-Auswertung hat nicht geklappt.',
    );
  }
  return data;
};

export const appendImages = (body: FormData, images: Blob[]) =>
  images.forEach((image, index) => body.append('Images', image, `foto-${index + 1}.jpg`));

export const requestAiSuggestion = async (params: {
  treeId: number;
  transcript: string;
  images: Blob[];
  /** Bereits gespeicherte Baumfotos, die mit ausgewertet werden sollen. */
  imageIds?: number[];
}): Promise<AiAnalyzeResponse> => {
  const body = new FormData();
  body.append('TreeId', String(params.treeId));
  body.append('Transcript', params.transcript);
  appendImages(body, params.images);
  (params.imageIds ?? []).forEach((id) => body.append('ImageIds', String(id)));
  return normalizeResponse(await postAiForm('/api/InspectionSuggestions/Analyze', body));
};

type Json = Record<string, unknown>;
export const asRecord = (value: unknown): Json => (value && typeof value === 'object' ? (value as Json) : {});
export const strings = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

const emptyArea = (): AiAreaSuggestion => ({ notes: '', findings: [] });

const normalizeArea = (raw: unknown): AiAreaSuggestion => {
  const value = asRecord(raw);
  const findings = Array.isArray(value.findings) ? value.findings.map(asRecord) : [];
  return {
    notes: typeof value.notes === 'string' ? value.notes : '',
    findings: findings
      .filter((f) => typeof f.key === 'string')
      .map((f) => ({
        key: f.key as string,
        label: typeof f.label === 'string' ? f.label : (f.key as string),
        description: typeof f.description === 'string' ? f.description : '',
        source: f.source === 'foto' || f.source === 'sprache' ? f.source : 'beides',
      })),
  };
};

export const normalizeResponse = (raw: unknown): AiAnalyzeResponse => {
  const data = asRecord(raw);
  const s = asRecord(data.suggestion);
  return {
    model: typeof data?.model === 'string' ? data.model : '',
    hints: strings(data.hints),
    suggestion: {
      isSafeForTraffic: typeof s.isSafeForTraffic === 'boolean' ? s.isSafeForTraffic : null,
      developmentalStage: typeof s.developmentalStage === 'string' ? s.developmentalStage : null,
      vitality: typeof s.vitality === 'string' ? s.vitality : null,
      description: typeof s.description === 'string' ? s.description : '',
      newInspectionIntervall: typeof s.newInspectionIntervall === 'number' ? s.newInspectionIntervall : null,
      measureDeadline: typeof s.measureDeadline === 'string' ? s.measureDeadline : null,
      suggestedMeasures: strings(s.suggestedMeasures),
      crownInspection: s.crownInspection ? normalizeArea(s.crownInspection) : emptyArea(),
      trunkInspection: s.trunkInspection ? normalizeArea(s.trunkInspection) : emptyArea(),
      stemBaseInspection: s.stemBaseInspection ? normalizeArea(s.stemBaseInspection) : emptyArea(),
    },
  };
};

export const countFindings = (suggestion: AiSuggestion) =>
  suggestion.crownInspection.findings.length +
  suggestion.trunkInspection.findings.length +
  suggestion.stemBaseInspection.findings.length;

/** Hängt Text an, ohne etwas zu überschreiben, was der Kontrolleur schon geschrieben hat. */
export const appendText = (existing: string, addition: string, separator = '; ') => {
  const current = existing.trim();
  const extra = addition.trim();
  if (!extra || current.toLocaleLowerCase().includes(extra.toLocaleLowerCase())) {
    return existing;
  }
  return current ? `${current}${separator}${extra}` : extra;
};

const applyArea = <T extends { notes: string }>(state: T, area: AiAreaSuggestion): T => {
  const next = { ...state } as Record<string, unknown>;
  area.findings.forEach((finding) => {
    if (typeof next[finding.key] !== 'boolean') {
      return; // Befund gibt es in diesem Bereich nicht
    }
    next[finding.key] = true;
    const descriptionKey = `${finding.key}Description`;
    next[descriptionKey] = appendText(String(next[descriptionKey] ?? ''), finding.description);
  });
  next.notes = appendText(state.notes, area.notes);
  return next as T;
};

/**
 * Übernimmt den KI-Vorschlag ins Formular. Befunde werden nur hinzugefügt, nie entfernt;
 * Texte werden angehängt. Felder, die die KI nicht beurteilt hat (null), bleiben unverändert.
 */
export const applySuggestion = (
  form: FormFields,
  sections: AiSections,
  suggestion: AiSuggestion,
): { form: FormFields; sections: AiSections } => {
  const nextForm: FormFields = { ...form, description: appendText(form.description, suggestion.description, ' ') };
  if (suggestion.developmentalStage && (DEVELOPMENTAL_STAGE_OPTIONS as readonly string[]).includes(suggestion.developmentalStage)) {
    nextForm.developmentalStage = suggestion.developmentalStage;
  }
  if (suggestion.vitality && (VITALITY_OPTIONS as readonly string[]).includes(suggestion.vitality)) {
    nextForm.vitality = suggestion.vitality as VitalityOption;
  }
  if (suggestion.newInspectionIntervall && suggestion.newInspectionIntervall > 0) {
    nextForm.newInspectionIntervall = suggestion.newInspectionIntervall;
  }
  if (suggestion.measureDeadline && (MEASURE_DEADLINE_OPTIONS as readonly string[]).includes(suggestion.measureDeadline)) {
    nextForm.measureDeadline = suggestion.measureDeadline;
  }
  if (suggestion.isSafeForTraffic !== null) {
    nextForm.isSafeForTraffic = suggestion.isSafeForTraffic;
  }
  return {
    form: nextForm,
    sections: {
      crown: applyArea(sections.crown, suggestion.crownInspection),
      trunk: applyArea(sections.trunk, suggestion.trunkInspection),
      stemBase: applyArea(sections.stemBase, suggestion.stemBaseInspection),
    },
  };
};

/** Ordnet vorgeschlagene Maßnahmen dem eigenen Katalog zu (Groß-/Kleinschreibung egal). */
export const matchMeasures = (
  suggested: string[],
  catalog: Array<{ id: number; measureName: string }>,
  translateName: (name: string) => string = (name) => name,
) => {
  const byName = new Map(catalog.map((m) => [m.measureName.trim().toLocaleLowerCase(), m.id]));
  const matchedIds: number[] = [];
  const missing: string[] = [];
  suggested.forEach((name) => {
    const id = byName.get(name.trim().toLocaleLowerCase()) ?? byName.get(translateName(name).trim().toLocaleLowerCase());
    if (id != null) {
      matchedIds.push(id);
    } else {
      missing.push(name);
    }
  });
  return { matchedIds: Array.from(new Set(matchedIds)), missing };
};

/**
 * Verkleinert ein Foto auf höchstens 1600 px Kantenlänge (JPEG). Spart Upload-Zeit im Feld
 * und hält das Gratis-Kontingent klein. Kann der Browser das Bild nicht lesen (z. B. HEIC
 * außerhalb von Safari), geht das Original raus.
 */
export const downscaleImage = async (file: File, maxEdge = 1600, quality = 0.82): Promise<Blob> => {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      return file;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
};
