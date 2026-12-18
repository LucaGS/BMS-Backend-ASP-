import React, { useEffect, useRef, useState } from 'react';
import { translate as t } from '@/shared/i18n';
import { getSettings } from '@/shared/settings/settingsStore';
import {
  AiRequestError,
  countFindings,
  downscaleImage,
  fetchAiAvailable,
  requestAiSuggestion,
  type AiAnalyzeResponse,
} from './aiSuggestion';

const MAX_PHOTOS = 4;

type Photo = { id: string; blob: Blob; previewUrl: string };

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};
type SpeechErrorEvent = { error?: string };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const getSpeechRecognition = (): (new () => SpeechRecognitionLike) | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  const w = window as unknown as Record<string, (new () => SpeechRecognitionLike) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

type AiAssistPanelProps = {
  treeId: number;
  disabled?: boolean;
  /** Übernimmt den Vorschlag ins Formular. Gibt eine kurze Rückmeldung für den Kontrolleur zurück. */
  onApply: (result: AiAnalyzeResponse) => Promise<string> | string;
};

const sourceLabel = (source: string) =>
  source === 'foto' ? t('Foto') : source === 'sprache' ? t('Diktat') : t('Foto und Diktat');

const AiAssistPanel: React.FC<AiAssistPanelProps> = ({ treeId, disabled = false, onApply }) => {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiAnalyzeResponse | null>(null);
  const [appliedMessage, setAppliedMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<Photo[]>([]);
  const SpeechRecognitionCtor = getSpeechRecognition();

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
    photosRef.current = photos;
  }, [photos]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    },
    [],
  );

  if (!available) {
    return null;
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    setError(null);
    const free = MAX_PHOTOS - photos.length;
    const selected = Array.from(files).slice(0, Math.max(0, free));
    if (files.length > free) {
      setError(t('Höchstens {count} Fotos pro Auswertung.', { count: MAX_PHOTOS }));
    }
    const prepared = await Promise.all(
      selected.map(async (file) => {
        const blob = await downscaleImage(file);
        return { id: `${Date.now()}-${Math.random()}`, blob, previewUrl: URL.createObjectURL(blob) };
      }),
    );
    setPhotos((prev) => [...prev, ...prepared].slice(0, MAX_PHOTOS));
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const photo = prev.find((p) => p.id === id);
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
      }
      return prev.filter((p) => p.id !== id);
    });
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
  };

  const startListening = () => {
    if (!SpeechRecognitionCtor) {
      return;
    }
    setError(null);
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = getSettings().language === 'en' ? 'en-GB' : 'de-DE';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i];
        if (piece.isFinal) {
          finalText += piece[0].transcript;
        } else {
          interimText += piece[0].transcript;
        }
      }
      if (finalText.trim()) {
        setTranscript((prev) => `${prev.trim()} ${finalText.trim()}`.trim());
      }
      setInterim(interimText);
    };
    recognition.onerror = (event) => {
      if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
        setError(t('Mikrofon ist nicht freigegeben. Bitte in den Browser-Einstellungen erlauben.'));
      } else if (event?.error && event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(t('Die Spracheingabe hat nicht geklappt. Bitte erneut versuchen oder tippen.'));
      }
    };
    recognition.onend = () => {
      setListening(false);
      setInterim('');
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setError(t('Die Spracheingabe hat nicht geklappt. Bitte erneut versuchen oder tippen.'));
    }
  };

  const analyze = async () => {
    stopListening();
    setError(null);
    setResult(null);
    setAppliedMessage(null);
    const text = `${transcript} ${interim}`.trim();
    if (!text && photos.length === 0) {
      setError(t('Bitte ein Foto aufnehmen oder einen Befund diktieren.'));
      return;
    }
    setAnalyzing(true);
    try {
      const response = await requestAiSuggestion({ treeId, transcript: text, images: photos.map((p) => p.blob) });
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
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || analyzing || photos.length >= MAX_PHOTOS}
              >
                {photos.length === 0 ? t('Foto aufnehmen') : t('Weiteres Foto')}
              </button>
              {SpeechRecognitionCtor && (
                <button
                  type="button"
                  className={`btn ${listening ? 'btn-danger' : 'btn-outline-primary'}`}
                  onClick={listening ? stopListening : startListening}
                  disabled={disabled || analyzing}
                  aria-pressed={listening}
                >
                  {listening ? t('Diktat beenden') : t('Befund diktieren')}
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                hidden
                data-testid="ai-photo-input"
                onChange={(event) => {
                  void addPhotos(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>

            {photos.length > 0 && (
              <div className="ai-assist__photos">
                {photos.map((photo, index) => (
                  <div key={photo.id} className="ai-assist__photo">
                    <img src={photo.previewUrl} alt={t('Foto {number}', { number: index + 1 })} />
                    <button
                      type="button"
                      className="ai-assist__photo-remove"
                      onClick={() => removePhoto(photo.id)}
                      aria-label={t('Foto {number} entfernen', { number: index + 1 })}
                      disabled={analyzing}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label htmlFor="aiTranscript" className="form-label small mt-3 mb-1">
              {t('Befund (diktiert oder getippt)')}
            </label>
            <textarea
              id="aiTranscript"
              className="form-control"
              rows={4}
              value={listening && interim ? `${transcript} ${interim}`.trim() : transcript}
              onChange={(event) => setTranscript(event.target.value)}
              readOnly={listening}
              disabled={disabled || analyzing}
              placeholder={t('z. B. Totholz in der Krone bis 5 cm, Pilz am Stammfuß, Vitalität 2')}
            />
            {listening && <div className="small text-danger mt-1">{t('Hört zu … Befunde jetzt einsprechen.')}</div>}
            {!SpeechRecognitionCtor && (
              <div className="small text-muted mt-1">
                {t('Dieser Browser kann nicht diktieren. Nutzen Sie das Mikrofon der Tastatur oder tippen Sie den Befund.')}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary w-100 mt-3"
              onClick={() => void analyze()}
              disabled={disabled || analyzing || (photos.length === 0 && !transcript.trim() && !interim.trim())}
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
