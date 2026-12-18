import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/shared/config/appConfig';
import { authFetch } from '@/shared/lib/auth';
import { translate as t } from '@/shared/i18n';
import {
  AiRequestError,
  asRecord,
  countFindings,
  fetchAiAvailable,
  requestAiSuggestion,
  type AiAnalyzeResponse,
} from './aiSuggestion';
import { clearAiHandoff, loadAiHandoff } from './aiHandoff';
import AiCaptureControls from './AiCaptureControls';
import StoredPhotoPicker, { type StoredPhoto } from './StoredPhotoPicker';
import { useAiCapture } from './useAiCapture';

const MAX_PHOTOS = 4;
/** So viele gespeicherte Fotos werden zur Auswahl angeboten (die neuesten). */
const MAX_STORED_SHOWN = 8;

type AiAssistPanelProps = {
  treeId: number;
  disabled?: boolean;
  /** Übernimmt den Vorschlag ins Formular. Gibt eine kurze Rückmeldung für den Kontrolleur zurück. */
  onApply: (result: AiAnalyzeResponse) => Promise<string> | string;
};

const sourceLabel = (source: string) =>
  source === 'foto' ? t('Foto') : source === 'sprache' ? t('Diktat') : t('Foto und Diktat');

const loadStoredPhotos = async (treeId: number): Promise<StoredPhoto[]> => {
  try {
    const response = await authFetch(`${API_BASE_URL}/api/Images/GetImages/${treeId}`);
    if (!response.ok) {
      return [];
    }
    const data: unknown = await response.json();
    if (!Array.isArray(data)) {
      return [];
    }
    return data
      .map(asRecord)
      .filter((item) => typeof item.id === 'number' && typeof item.contentUrl === 'string')
      .map((item) => ({
        id: item.id as number,
        contentUrl: item.contentUrl as string,
        fileName: typeof item.fileName === 'string' ? item.fileName : '',
      }))
      .sort((a, b) => b.id - a.id)
      .slice(0, MAX_STORED_SHOWN);
  } catch {
    return [];
  }
};

const AiAssistPanel: React.FC<AiAssistPanelProps> = ({ treeId, disabled = false, onApply }) => {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [storedPhotos, setStoredPhotos] = useState<StoredPhoto[]>([]);
  const [selectedStoredIds, setSelectedStoredIds] = useState<number[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AiAnalyzeResponse | null>(null);
  const [appliedMessage, setAppliedMessage] = useState<string | null>(null);
  const capture = useAiCapture(MAX_PHOTOS - selectedStoredIds.length);
  const { photos, error, setError } = capture;

  useEffect(() => {
    let active = true;
    void fetchAiAvailable().then((value) => {
      if (active) {
        setAvailable(value);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!available) {
      return;
    }
    let active = true;
    void loadStoredPhotos(treeId).then((loaded) => {
      if (!active) {
        return;
      }
      setStoredPhotos(loaded);
      // Fotos vom Anlegen des Baums: gleich ausgewählt und Bereich aufgeklappt.
      const handoff = loadAiHandoff(treeId).filter((id) => loaded.some((photo) => photo.id === id));
      if (handoff.length > 0) {
        setSelectedStoredIds(handoff.slice(0, MAX_PHOTOS));
        setExpanded(true);
      }
    });
    return () => {
      active = false;
    };
  }, [available, treeId]);

  if (!available) {
    return null;
  }

  const toggleStored = (id: number) =>
    setSelectedStoredIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));

  const photoCount = photos.length + selectedStoredIds.length;

  const analyze = async () => {
    capture.stopListening();
    setError(null);
    setResult(null);
    setAppliedMessage(null);
    const text = capture.fullText();
    if (!text && photoCount === 0) {
      setError(t('Bitte ein Foto aufnehmen oder einen Befund diktieren.'));
      return;
    }
    setAnalyzing(true);
    try {
      const response = await requestAiSuggestion({
        treeId,
        transcript: text,
        images: photos.map((p) => p.blob),
        imageIds: selectedStoredIds,
      });
      setResult(response);
    } catch (requestError) {
      setError(
        requestError instanceof AiRequestError ? t(requestError.message) : t('Die KI-Auswertung hat nicht geklappt.'),
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const apply = async () => {
    if (!result) {
      return;
    }
    const message = await onApply(result);
    clearAiHandoff(treeId);
    setAppliedMessage(message);
    setResult(null);
  };

  const suggestion = result?.suggestion;
  const findingGroups = suggestion
    ? ([
        [t('Krone'), suggestion.crownInspection],
        [t('Stamm'), suggestion.trunkInspection],
        [t('Stammfuß'), suggestion.stemBaseInspection],
      ] as const)
    : [];

  return (
    <div className="col-12">
      <div className="ai-assist" data-tour="inspection-ai">
        <button
          type="button"
          className="ai-assist__header"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span className="ai-assist__badge" aria-hidden="true">
            KI
          </span>
          <span className="flex-grow-1 text-start">
            <span className="fw-semibold d-block">{t('Foto und Diktat auswerten')}</span>
            <span className="text-muted small">{t('Befunde fotografieren und einsprechen, die KI füllt das Formular vor.')}</span>
          </span>
          <span className="text-muted" aria-hidden="true">
            {expanded ? '−' : '+'}
          </span>
        </button>

        {expanded && (
          <div className="ai-assist__body">
            <AiCaptureControls
              capture={capture}
              disabled={disabled || analyzing}
              textareaId="aiTranscript"
              label={t('Befund (diktiert oder getippt)')}
              placeholder={t('z. B. Totholz in der Krone bis 5 cm, Pilz am Stammfuß, Vitalität 2')}
              dictateLabel={t('Befund diktieren')}
            >
              <StoredPhotoPicker
                photos={storedPhotos}
                selectedIds={selectedStoredIds}
                canSelectMore={photoCount < MAX_PHOTOS}
                disabled={disabled || analyzing}
                onToggle={toggleStored}
              />
            </AiCaptureControls>

            <button
              type="button"
              className="btn btn-primary w-100 mt-3"
              onClick={() => void analyze()}
              disabled={disabled || analyzing || (photoCount === 0 && !capture.fullText())}
            >
              {analyzing ? t('KI wertet aus …') : t('Auswerten')}
            </button>

            {error && (
              <div className="alert alert-warning py-2 mt-3 mb-0" role="alert">
                {error}
              </div>
            )}
            {appliedMessage && (
              <div className="alert alert-success py-2 mt-3 mb-0" role="status">
                {appliedMessage}
              </div>
            )}

            {suggestion && (
              <div className="ai-assist__result mt-3" aria-live="polite">
                <div className="fw-semibold mb-2">{t('Vorschlag der KI')}</div>
                {countFindings(suggestion) === 0 && (
                  <p className="text-muted small mb-2">{t('Keine Befunde erkannt.')}</p>
                )}
                {findingGroups.map(([title, area]) =>
                  area.findings.length > 0 || area.notes ? (
                    <div key={title} className="mb-2">
                      <div className="small text-muted">{title}</div>
                      <ul className="list-unstyled mb-0">
                        {area.findings.map((finding) => (
                          <li key={finding.key}>
                            <span className="fw-semibold">{t(finding.label)}</span>
                            {finding.description ? ` – ${finding.description}` : ''}{' '}
                            <span className="text-muted small">({sourceLabel(finding.source)})</span>
                          </li>
                        ))}
                        {area.notes && <li className="text-muted">{area.notes}</li>}
                      </ul>
                    </div>
                  ) : null,
                )}
                <dl className="ai-assist__facts small mb-2">
                  {suggestion.vitality && (
                    <>
                      <dt>{t('Vitalität')}</dt>
                      <dd>{t(suggestion.vitality)}</dd>
                    </>
                  )}
                  {suggestion.developmentalStage && (
                    <>
                      <dt>{t('Entwicklungsstadium')}</dt>
                      <dd>{t(suggestion.developmentalStage)}</dd>
                    </>
                  )}
                  {suggestion.suggestedMeasures.length > 0 && (
                    <>
                      <dt>{t('Maßnahmen')}</dt>
                      <dd>
                        {suggestion.suggestedMeasures.map((m) => t(m)).join(', ')}
                        {suggestion.measureDeadline ? ` (${t(suggestion.measureDeadline)})` : ''}
                      </dd>
                    </>
                  )}
                  {suggestion.isSafeForTraffic !== null && (
                    <>
                      <dt>{t('Verkehrssicher')}</dt>
                      <dd>{suggestion.isSafeForTraffic ? t('Ja') : t('Nein')}</dd>
                    </>
                  )}
                </dl>
                {suggestion.description && <p className="small mb-2">{suggestion.description}</p>}
                {result.hints.length > 0 && (
                  <ul className="small text-muted mb-2 ps-3">
                    {result.hints.map((hint) => (
                      <li key={hint}>{hint}</li>
                    ))}
                  </ul>
                )}
                <div className="d-flex flex-wrap gap-2">
                  <button type="button" className="btn btn-success" onClick={() => void apply()} disabled={disabled}>
                    {t('In Formular übernehmen')}
                  </button>
                  <button type="button" className="btn btn-outline-secondary" onClick={() => setResult(null)}>
                    {t('Verwerfen')}
                  </button>
                </div>
                <div className="small text-muted mt-2">
                  {t('Nur ein Vorschlag: Bitte alles prüfen, bevor Sie speichern.')}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AiAssistPanel;
