const de = 'de-DE';

export function money(cents: number | null | undefined, currency = 'EUR'): string {
  return new Intl.NumberFormat(de, { style: 'currency', currency }).format((cents ?? 0) / 100);
}

export function number(value: number | null | undefined, digits = 0): string {
  return new Intl.NumberFormat(de, { maximumFractionDigits: digits }).format(value ?? 0);
}

export function bytes(value: number | null | undefined): string {
  const v = value ?? 0;
  if (v < 1024 * 1024) return `${number(v / 1024, 0)} KB`;
  if (v < 1024 * 1024 * 1024) return `${number(v / 1024 / 1024, 1)} MB`;
  return `${number(v / 1024 / 1024 / 1024, 2)} GB`;
}

export function date(value: string | null | undefined): string {
  if (!value) return '–';
  return new Date(value).toLocaleDateString(de, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return '–';
  return new Date(value).toLocaleString(de, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function relative(value: string | null | undefined): string {
  if (!value) return 'nie';
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days < 60) return `vor ${days} Tagen`;
  return `vor ${Math.round(days / 30)} Monaten`;
}

export function limit(value: number | null | undefined): string {
  return value == null ? 'unbegrenzt' : number(value);
}

/** Für <input type="date">: YYYY-MM-DD oder leer. */
export function toDateInput(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : '';
}

export function fromDateInput(value: string): string | null {
  return value ? new Date(`${value}T00:00:00Z`).toISOString() : null;
}

export function optionalInt(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function eurosToCents(value: string): number {
  const parsed = Number.parseFloat(value.replace(',', '.'));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export function centsToEuros(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export const statusLabels: Record<string, string> = {
  none: 'Kein Abo',
  trialing: 'Testphase',
  active: 'Aktiv',
  past_due: 'Zahlung offen',
  canceled: 'Gekündigt',
  draft: 'Entwurf',
  open: 'Offen',
  paid: 'Bezahlt',
  void: 'Storniert',
  revoked: 'Widerrufen',
  expired: 'Abgelaufen',
  monthly: 'monatlich',
  yearly: 'jährlich',
  info: 'Info',
  feature: 'Neue Funktion',
  warning: 'Hinweis',
  maintenance: 'Wartung',
};

export const label = (key: string) => statusLabels[key] ?? key;
