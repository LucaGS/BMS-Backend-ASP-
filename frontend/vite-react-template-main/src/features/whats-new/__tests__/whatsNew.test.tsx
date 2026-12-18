import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, renderWithRouter, screen } from '@/test/test-utils';
import { en } from '@/shared/i18n/en';
import { openTutorialWelcome, resetTutorial } from '@/features/tutorial/tutorialStore';
import { closeHelpChat, isHelpChatOpen } from '@/features/help/helpStore';
import { MAX_RELEASES_SHOWN, RELEASES } from '../releases';
import {
  closeWhatsNew,
  getUnseenReleases,
  markAllWhatsNewSeen,
  openWhatsNew,
  WHATS_NEW_STORAGE_KEY,
} from '../whatsNewStore';
import WhatsNewHost from '../components/WhatsNewHost';

const firstTitle = RELEASES[0].features[0].title;

describe('whats new', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    resetTutorial();
    closeWhatsNew();
    closeHelpChat();
    window.localStorage.clear();
  });

  it('has unique release ids and English texts for everything', () => {
    const ids = RELEASES.map((release) => release.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = RELEASES.flatMap((release) =>
      release.features.flatMap((feature) => [feature.title, feature.text, feature.action?.label].filter(Boolean) as string[]),
    );
    expect(keys.filter((key) => !(key in en))).toEqual([]);
  });

  it('lists releases the device has not seen yet', () => {
    expect(getUnseenReleases().length).toBe(Math.min(RELEASES.length, MAX_RELEASES_SHOWN));
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, JSON.stringify({ seen: RELEASES.slice(1).map((r) => r.id) }));
    expect(getUnseenReleases().map((r) => r.id)).toEqual([RELEASES[0].id]);
    markAllWhatsNewSeen();
    expect(getUnseenReleases()).toEqual([]);
  });

  it('shows the popup once after a deploy with new features', () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, JSON.stringify({ seen: [] }));
    const { unmount } = renderWithRouter(<WhatsNewHost isAuthenticated />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(firstTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Los geht’s' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    // Nächster App-Start ohne neuen Deploy: kein Popup.
    renderWithRouter(<WhatsNewHost isAuthenticated />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays hidden when logged out', () => {
    renderWithRouter(<WhatsNewHost isAuthenticated={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('marks everything as seen for a new user who gets the tour', () => {
    act(() => openTutorialWelcome());
    renderWithRouter(<WhatsNewHost isAuthenticated />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getUnseenReleases()).toEqual([]);
  });

  it('can be reopened from the settings and runs feature actions', () => {
    markAllWhatsNewSeen();
    renderWithRouter(<WhatsNewHost isAuthenticated />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => openWhatsNew());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const helpAction = RELEASES.flatMap((r) => r.features).find((f) => f.action && 'helpChat' in f.action);
    if (helpAction?.action) {
      fireEvent.click(screen.getByRole('button', { name: `${helpAction.action.label} ›` }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(isHelpChatOpen()).toBe(true);
    }
  });
});
