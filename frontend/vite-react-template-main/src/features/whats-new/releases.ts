/**
 * Neuigkeiten, die nach einem Deploy einmal als Popup vorgestellt werden.
 *
 * So kommt eine neue Funktion ins Popup: einen neuen Eintrag OBEN in die Liste setzen, mit einer neuen,
 * eindeutigen `id` (Datum des Deploys, bei mehreren am Tag mit Suffix, z. B. `2027-01-10-b`). Alle Texte
 * sind deutsche Originaltexte; die englische Übersetzung gehört in `src/shared/i18n/en-whats-new.ts`
 * (ein Test prüft, dass keine fehlt).
 *
 * Wer die App nach dem Deploy zum ersten Mal öffnet, sieht alle Einträge, die er noch nicht kennt.
 * Deploys ohne neuen Eintrag (z. B. reine Fehlerbehebungen) zeigen kein Popup.
 */

export type WhatsNewIcon = 'camera' | 'sparkle' | 'route' | 'link' | 'help' | 'mail';

export type WhatsNewAction =
  /** Seite in der App öffnen. */
  | { label: string; to: string }
  /** Hilfe-Chat öffnen. */
  | { label: string; helpChat: true };

export type WhatsNewFeature = {
  icon: WhatsNewIcon;
  title: string;
  text: string;
  action?: WhatsNewAction;
};

export type WhatsNewRelease = {
  /** Eindeutig und nie wieder ändern: darüber merkt sich die App, was schon gezeigt wurde. */
  id: string;
  /** ISO-Datum des Deploys, für die Anzeige. */
  date: string;
  features: WhatsNewFeature[];
};

/** Neueste zuerst. */
export const RELEASES: WhatsNewRelease[] = [
  {
    id: '2026-12-18',
    date: '2026-12-18',
    features: [
      {
        icon: 'camera',
        title: 'Baum per Foto und Diktat anlegen',
        text: 'Foto machen, Art und Maße einsprechen: Die KI füllt das Formular für den neuen Baum vor. Das Foto wird gleich zum Baumfoto für die erste Kontrolle.',
        action: { label: 'Zu den Grünflächen', to: '/green-areas' },
      },
      {
        icon: 'sparkle',
        title: 'Befunde per Foto und Diktat',
        text: 'In der Kontrolle schlägt die KI aus Foto und Diktat Befunde, Vitalität und Maßnahmen vor. Sie prüfen und übernehmen mit einem Tipp.',
      },
      {
        icon: 'route',
        title: 'Kontrollrunde',
        text: 'Die Kontrolle hat jetzt eine eigene Seite. Nach dem Speichern geht es direkt zum nächsten fälligen Baum.',
        action: { label: 'Fällige Bäume ansehen', to: '/trees?filter=now' },
      },
    ],
  },
  {
    id: '2026-12-17',
    date: '2026-12-17',
    features: [
      {
        icon: 'link',
        title: 'Kunden-Link',
        text: 'Teilen Sie eine Grünfläche per Link mit Ihrem Kunden. Er sieht Bäume, Zustand und offene Maßnahmen, ohne Login und ohne etwas ändern zu können.',
      },
      {
        icon: 'mail',
        title: 'Ansprechpartner und Erinnerungsmail',
        text: 'Hinterlegen Sie an der Grünfläche einen Ansprechpartner und schicken Sie ihm eine fertige Mail mit allen fälligen Bäumen.',
      },
      {
        icon: 'help',
        title: 'Hilfe-Chat',
        text: 'Fragen zur App? Der Hilfe-Chat antwortet sofort und zeigt Abläufe auf Wunsch Schritt für Schritt vor.',
        action: { label: 'Hilfe-Chat öffnen', helpChat: true },
      },
    ],
  },
];

/** Höchstens so viele Deploys auf einmal zeigen, damit das Popup kurz bleibt. */
export const MAX_RELEASES_SHOWN = 3;
