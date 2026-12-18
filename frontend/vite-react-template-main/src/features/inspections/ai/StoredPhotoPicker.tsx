import React, { useEffect, useState } from 'react';
import { translate as t } from '@/shared/i18n';
import { getCachedTreeImageUrl } from '@/features/trees/utils/treeImageCache';

export type StoredPhoto = { id: number; contentUrl: string; fileName: string };

const Thumbnail: React.FC<{ photo: StoredPhoto; alt: string }> = ({ photo, alt }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    getCachedTreeImageUrl(photo.contentUrl)
      .then((value) => active && setUrl(value))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [photo.contentUrl]);
  return url ? <img src={url} alt={alt} /> : <span className="ai-assist__photo-placeholder" aria-label={alt} />;
};

type StoredPhotoPickerProps = {
  photos: StoredPhoto[];
  selectedIds: number[];
  canSelectMore: boolean;
  disabled: boolean;
  onToggle: (id: number) => void;
};

/** Bereits gespeicherte Baumfotos, die zur Auswertung an- und abgewählt werden können. */
const StoredPhotoPicker: React.FC<StoredPhotoPickerProps> = ({ photos, selectedIds, canSelectMore, disabled, onToggle }) => {
  if (photos.length === 0) {
    return null;
  }
  return (
    <div className="mt-3">
      <div className="small text-muted mb-1">{t('Gespeicherte Baumfotos mit auswerten')}</div>
      <div className="ai-assist__photos mt-0">
        {photos.map((photo, index) => {
          const selected = selectedIds.includes(photo.id);
          return (
            <button
              key={photo.id}
              type="button"
              className={`ai-assist__photo ai-assist__photo--stored${selected ? ' ai-assist__photo--selected' : ''}`}
              aria-pressed={selected}
              onClick={() => onToggle(photo.id)}
              disabled={disabled || (!selected && !canSelectMore)}
              title={photo.fileName}
            >
              <Thumbnail photo={photo} alt={t('Gespeichertes Foto {number}', { number: index + 1 })} />
              {selected && (
                <span className="ai-assist__photo-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default StoredPhotoPicker;
