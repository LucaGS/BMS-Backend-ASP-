import { useEffect, useRef, useState } from 'react';
import { translate as t } from '@/shared/i18n';
import { getSettings } from '@/shared/settings/settingsStore';
import { downscaleImage } from './aiSuggestion';

/** Fotos und Diktat für eine KI-Auswertung erfassen (Kontrolle und Baum anlegen). */

export type CapturedPhoto = { id: string; blob: Blob; previewUrl: string };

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

export type AiCapture = ReturnType<typeof useAiCapture>;

/**
 * @param maxPhotos Höchstzahl neuer Fotos (kann kleiner werden, wenn gespeicherte Fotos mitgehen).
 */
export const useAiCapture = (maxPhotos: number) => {
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const photosRef = useRef<CapturedPhoto[]>([]);
  const SpeechRecognitionCtor = getSpeechRecognition();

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

  const addPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    setError(null);
    const free = Math.max(0, maxPhotos - photos.length);
    const selected = Array.from(files).slice(0, free);
    if (files.length > free) {
      setError(t('Höchstens {count} Fotos pro Auswertung.', { count: 4 }));
    }
    const prepared = await Promise.all(
      selected.map(async (file) => {
        const blob = await downscaleImage(file);
        return { id: `${Date.now()}-${Math.random()}`, blob, previewUrl: URL.createObjectURL(blob) };
      }),
    );
    setPhotos((prev) => [...prev, ...prepared].slice(0, Math.max(0, maxPhotos)));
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

  /** Alles verwerfen, z. B. nachdem der Baum angelegt wurde. */
  const reset = () => {
    recognitionRef.current?.stop();
    setPhotos((prev) => {
      prev.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
      return [];
    });
    setTranscript('');
    setInterim('');
    setError(null);
  };

  /** Diktierter und getippter Text inklusive dessen, was gerade noch erkannt wird. */
  const fullText = () => `${transcript} ${interim}`.trim();

  return {
    photos,
    addPhotos,
    removePhoto,
    transcript,
    setTranscript,
    interim,
    listening,
    startListening,
    stopListening,
    speechSupported: SpeechRecognitionCtor !== null,
    error,
    setError,
    fullText,
    reset,
    maxPhotos,
  };
};
