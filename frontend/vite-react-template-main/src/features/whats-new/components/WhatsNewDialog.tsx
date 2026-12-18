import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getLocale, useT } from '@/shared/i18n';
import { useSettings } from '@/shared/settings/useSettings';
import type { WhatsNewAction, WhatsNewRelease } from '../releases';
import WhatsNewIcon from './WhatsNewIcon';

type WhatsNewDialogProps = {
  releases: WhatsNewRelease[];
  onClose: () => void;
  onAction: (action: WhatsNewAction) => void;
};

const formatDate = (iso: string, locale: string) => {
  const date = new Date(`${iso}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Popup "Neu in BMS": stellt die Funktionen der letzten Deploys vor. Am Handy als Bottom Sheet. */
const WhatsNewDialog: React.FC<WhatsNewDialogProps> = ({ releases, onClose, onAction }) => {
  const t = useT();
  const [{ language }] = useSettings();
  const locale = getLocale(language);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const showDates = releases.length > 1;

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    document.body.classList.add('app-modal-open');
    return () => document.body.classList.remove('app-modal-open');
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  let index = 0;

  return createPortal(
    <div className="whats-new" role="dialog" aria-modal="true" aria-labelledby="whats-new-title">
      <button type="button" className="whats-new__backdrop" aria-label={t('Schließen')} tabIndex={-1} onClick={onClose} />
      <div className="whats-new__panel">
        <div className="whats-new__kicker">{t('Neu in BMS')}</div>
        <h2 id="whats-new-title" className="whats-new__title">
          {t('Das ist neu seit Ihrem letzten Besuch')}
        </h2>

        <div className="whats-new__releases">
          {releases.map((release) => (
            <section key={release.id} className="whats-new__release" aria-label={formatDate(release.date, locale)}>
              {showDates && <h3 className="whats-new__date">{formatDate(release.date, locale)}</h3>}
              <ul className="whats-new__features">
                {release.features.map((feature) => {
                  const i = index++;
                  return (
                    <li key={feature.title} className="whats-new__feature" style={{ ['--i' as string]: i } as React.CSSProperties}>
                      <WhatsNewIcon name={feature.icon} />
                      <div className="whats-new__feature-body">
                        <div className="whats-new__feature-title">{t(feature.title)}</div>
                        <p className="whats-new__feature-text">{t(feature.text)}</p>
                        {feature.action && (
                          <button
                            type="button"
                            className="btn btn-link whats-new__feature-action"
                            onClick={() => onAction(feature.action as WhatsNewAction)}
                          >
                            {t(feature.action.label)} ›
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <div className="whats-new__actions">
          <button ref={closeRef} type="button" className="btn btn-success btn-lg" onClick={onClose}>
            {t('Los geht’s')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default WhatsNewDialog;
