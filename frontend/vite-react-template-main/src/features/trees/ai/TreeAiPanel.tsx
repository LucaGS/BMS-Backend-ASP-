import React, { useEffect, useState } from 'react';
import { translate as t } from '@/shared/i18n';
import { AiRequestError, fetchAiAvailable } from '@/features/inspections/ai/aiSuggestion';
import AiCaptureControls from '@/features/inspections/ai/AiCaptureControls';
import type { AiCapture } from '@/features/inspections/ai/useAiCapture';
import { requestTreeSuggestion, type TreeAiResponse } from './treeAiSuggestion';

type TreeAiPanelProps = {
  greenAreaId: number;
  /** Fotos und Diktat leben im Formular, damit die Fotos nach dem Anlegen gespeichert werden können. */
  capture: AiCapture;
  disabled?: boolean;
  savePhotos: boolean;
  onSavePhotosChange: (value: boolean) => void;
  onApply: (result: TreeAiResponse) => void;
};

const certaintyLabel = (certainty: string) => {
  switch (certainty) {
    case 'diktiert':
      return t('diktiert');
    case 'sicher':
      return t('vom Foto erkannt');
    case 'vermutet':
      return t('vom Foto vermutet, bitte prüfen');
    default:
      return t('unsicher, bitte prüfen');
  }
};

const estimated = (value: boolean) => (value ? ` (${t('geschätzt')})` : '');

const TreeAiPanel: React.FC<TreeAiPanelProps> = ({
  greenAreaId,
  capture,
  disabled = false,
  savePhotos,
  onSavePhotosChange,
  onApply,
}) => {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<TreeAiResponse | null>(null);
  const [applied, setApplied] = useState(false);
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

  if (!available) {
    return null;
  }

  const analyze = async () => {
    capture.stopListening();
    setError(null);
    setResult(null);
    setApplied(false);
    const text = capture.fullText();
    if (!text && photos.length === 0) {
      setError(t('Bitte ein Foto aufnehmen oder den Baum beschreiben.'));
      return;
    }
    setAnalyzing(true);
    try {
      setResult(await requestTreeSuggestion({ greenAreaId, transcript: text, images: photos.map((p) => p.blob) }));
    } catch (requestError) {
      setError(
        requestError instanceof AiRequestError ? t(requestError.message) : t('Die KI-Auswertung hat nicht geklappt.'),
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const apply = () => {
    if (!result) {
      return;
    }
    onApply(result);
    setResult(null);
    setApplied(true);
  };

  const s = result?.suggestion;
  const facts: Array<[string, string]> = s
    ? ([
        [t('Art'), s.species ? `${s.species} – ${certaintyLabel(s.speciesCertainty)}` : ''],
        [t('Nummer'), s.number ? String(s.number) : ''],
        [t('Baumhöhe (m)'), s.treeSizeMeters ? `${s.treeSizeMeters}${estimated(s.treeSizeEstimated)}` : ''],
        [
          t('Kronendurchmesser (m)'),
          s.crownDiameterMeters ? `${s.crownDiameterMeters}${estimated(s.crownDiameterEstimated)}` : '',
        ],
        [t('Anzahl Stämme'), s.numberOfTrunks ? String(s.numberOfTrunks) : ''],
        [t('Stammdurchmesser'), s.trunkDiametersCm.length ? `${s.trunkDiametersCm.join(', ')} cm` : ''],
        [t('Sicherheitserwartung Verkehr'), s.trafficSafetyExpectation ? t(s.trafficSafetyExpectation) : ''],
      ] as Array<[string, string]>).filter(([, value]) => value)
    : [];

  return (
    <div className="ai-assist ai-assist--inline" data-tour="tree-ai">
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
          <span className="fw-semibold d-block">{t('Baum per Foto und Diktat erfassen')}</span>
          <span className="text-muted small">{t('Baum fotografieren und beschreiben, die KI füllt die Baumdaten vor.')}</span>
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
            textareaId="treeAiTranscript"
            label={t('Beschreibung (diktiert oder getippt)')}
            placeholder={t('z. B. Nummer 12, Stieleiche, etwa 18 Meter hoch, Stammumfang 1,20 m, steht am Gehweg')}
            dictateLabel={t('Baum beschreiben')}
          />

          {photos.length > 0 && (
            <div className="form-check mt-3">
              <input
                className="form-check-input"
                type="checkbox"
                id="treeAiSavePhotos"
                checked={savePhotos}
                onChange={(event) => onSavePhotosChange(event.target.checked)}
                disabled={disabled}
              />
              <label className="form-check-label small" htmlFor="treeAiSavePhotos">
                {t('Fotos beim Anlegen als Baumfotos speichern (für die erste Kontrolle)')}
              </label>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary w-100 mt-3"
            onClick={() => void analyze()}
            disabled={disabled || analyzing || (photos.length === 0 && !capture.fullText())}
          >
            {analyzing ? t('KI wertet aus …') : t('Auswerten')}
          </button>

          {error && (
            <div className="alert alert-warning py-2 mt-3 mb-0" role="alert">
              {error}
            </div>
          )}
          {applied && (
            <div className="alert alert-success py-2 mt-3 mb-0" role="status">
              {t('Vorschlag übernommen. Bitte die Werte in allen Schritten prüfen.')}
            </div>
          )}

          {s && result && (
            <div className="ai-assist__result mt-3" aria-live="polite">
              <div className="fw-semibold mb-2">{t('Vorschlag der KI')}</div>
              {facts.length === 0 ? (
                <p className="text-muted small mb-2">{t('Keine Baumdaten erkannt.')}</p>
              ) : (
                <dl className="ai-assist__facts small mb-2">
                  {facts.map(([label, value]) => (
                    <React.Fragment key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              )}
              {result.hints.length > 0 && (
                <ul className="small text-muted mb-2 ps-3">
                  {result.hints.map((hint) => (
                    <li key={hint}>{hint}</li>
                  ))}
                </ul>
              )}
              <div className="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={apply}
                  disabled={disabled || facts.length === 0}
                >
                  {t('In Formular übernehmen')}
                </button>
                <button type="button" className="btn btn-outline-secondary" onClick={() => setResult(null)}>
                  {t('Verwerfen')}
                </button>
              </div>
              <div className="small text-muted mt-2">{t('Nur ein Vorschlag: Bitte alles prüfen, bevor Sie speichern.')}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TreeAiPanel;
