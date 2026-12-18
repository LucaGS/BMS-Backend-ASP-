import React, { useRef } from 'react';
import { translate as t } from '@/shared/i18n';
import type { AiCapture } from './useAiCapture';

type AiCaptureControlsProps = {
  capture: AiCapture;
  disabled: boolean;
  textareaId: string;
  label: string;
  placeholder: string;
  dictateLabel: string;
  /** Wird zwischen Fotos und Textfeld angezeigt, z. B. bereits gespeicherte Baumfotos. */
  children?: React.ReactNode;
};

/** Knöpfe für Foto und Diktat, Vorschaubilder und das Textfeld für den diktierten Text. */
const AiCaptureControls: React.FC<AiCaptureControlsProps> = ({
  capture,
  disabled,
  textareaId,
  label,
  placeholder,
  dictateLabel,
  children,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { photos, listening, interim, transcript } = capture;

  return (
    <>
      <div className="d-flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-outline-primary"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || photos.length >= capture.maxPhotos}
        >
          {photos.length === 0 ? t('Foto aufnehmen') : t('Weiteres Foto')}
        </button>
        {capture.speechSupported && (
          <button
            type="button"
            className={`btn ${listening ? 'btn-danger' : 'btn-outline-primary'}`}
            onClick={listening ? capture.stopListening : capture.startListening}
            disabled={disabled}
            aria-pressed={listening}
          >
            {listening ? t('Diktat beenden') : dictateLabel}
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
            void capture.addPhotos(event.target.files);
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
                onClick={() => capture.removePhoto(photo.id)}
                aria-label={t('Foto {number} entfernen', { number: index + 1 })}
                disabled={disabled}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {children}

      <label htmlFor={textareaId} className="form-label small mt-3 mb-1">
        {label}
      </label>
      <textarea
        id={textareaId}
        className="form-control"
        rows={4}
        value={listening && interim ? `${transcript} ${interim}`.trim() : transcript}
        onChange={(event) => capture.setTranscript(event.target.value)}
        readOnly={listening}
        disabled={disabled}
        placeholder={placeholder}
      />
      {listening && <div className="small text-danger mt-1">{t('Hört zu … jetzt einsprechen.')}</div>}
      {!capture.speechSupported && (
        <div className="small text-muted mt-1">
          {t('Dieser Browser kann nicht diktieren. Nutzen Sie das Mikrofon der Tastatur oder tippen Sie den Text.')}
        </div>
      )}
    </>
  );
};

export default AiCaptureControls;
