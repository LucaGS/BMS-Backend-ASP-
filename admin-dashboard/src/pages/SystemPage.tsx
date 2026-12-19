import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api/client';
import type { Setting, SystemStatus } from '../api/types';
import { Badge, Card, ErrorBox, Loading, PageHeader, useAction, useApi, type BadgeTone } from '../components/ui';
import { bytes, dateTime, number } from '../format';

const statusTone = (s: string): BadgeTone => (s === 'ok' ? 'good' : s === 'warn' || s === 'not_configured' ? 'warn' : 'danger');
const statusText: Record<string, string> = { ok: 'OK', warn: 'Hinweis', error: 'Fehler', not_configured: 'Nicht eingerichtet', down: 'Nicht erreichbar' };

export default function SystemPage() {
  const status = useApi<SystemStatus>('/api/Admin/System/Status');
  const s = status.data;

  return (
    <>
      <PageHeader
        title="Systemstatus"
        subtitle={s ? `Geprüft ${dateTime(s.checkedAt)}` : undefined}
        actions={
          <button type="button" className="btn" onClick={status.reload} disabled={status.loading}>
            Neu prüfen
          </button>
        }
      />
      <ErrorBox message={status.error} />
      {!s ? (
        status.loading && <Loading />
      ) : (
        <>
          <div className="grid-3">
            <Card title="Backend">
              <Badge tone="good">Läuft</Badge>
              <dl className="facts compact">
                <dt>Umgebung</dt>
                <dd>{s.runtime.railwayEnvironment || s.runtime.environment}</dd>
                <dt>Commit</dt>
                <dd className="mono" title={s.runtime.commitMessage}>
                  {s.runtime.commit ? s.runtime.commit.slice(0, 7) : '–'}
                </dd>
                <dt>Läuft seit</dt>
                <dd>{uptime(s.runtime.uptimeSeconds)}</dd>
                <dt>Speicher</dt>
                <dd>{number(s.runtime.memoryMb, 0)} MB</dd>
                <dt>.NET</dt>
                <dd>{s.runtime.dotnet}</dd>
              </dl>
            </Card>
            <Card title="Datenbank">
              <Badge tone={s.database.status === 'ok' ? 'good' : 'danger'}>{s.database.status === 'ok' ? 'OK' : s.database.status}</Badge>
              <dl className="facts compact">
                <dt>Antwortzeit</dt>
                <dd>{s.database.latencyMs ?? '–'} ms</dd>
                <dt>Größe</dt>
                <dd>{s.database.sizeBytes != null ? `${bytes(s.database.sizeBytes)} von ${bytes(s.database.volumeBytes)}` : '–'}</dd>
                <dt>Offene Migrationen</dt>
                <dd>{s.database.pendingMigrations.length || 'keine'}</dd>
              </dl>
              {s.database.sizeBytes != null && (
                <div className="progress" role="progressbar" aria-valuenow={Math.round((s.database.sizeBytes / s.database.volumeBytes) * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${Math.min(100, (s.database.sizeBytes / s.database.volumeBytes) * 100)}%` }} />
                </div>
              )}
            </Card>
            <Card title="KI-Dienst">
              <Badge tone={statusTone(s.aiService.status)}>{statusText[s.aiService.status] ?? s.aiService.status}</Badge>
              <dl className="facts compact">
                <dt>Antwortzeit</dt>
                <dd>{s.aiService.latencyMs != null ? `${s.aiService.latencyMs} ms` : '–'}</dd>
              </dl>
              <p className="muted small mono wrap">{s.aiService.detail}</p>
            </Card>
          </div>
          <Card title="Konfiguration">
            <ul className="checks">
              {s.checks.map((c) => (
                <li key={c.name}>
                  <Badge tone={statusTone(c.status)}>{statusText[c.status]}</Badge>
                  <strong>{c.name}</strong>
                  <span className="muted">{c.detail}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Datensätze">
            <div className="counts">
              {Object.entries(s.counts).map(([k, v]) => (
                <div key={k}>
                  <strong>{number(v)}</strong>
                  <span className="muted small">{countLabels[k] ?? k}</span>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
      <SettingsCard />
    </>
  );
}

function SettingsCard() {
  const { data, error } = useApi<Setting[]>('/api/Admin/System/Settings');
  const action = useAction();
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) setValues(Object.fromEntries(data.map((s) => [s.key, s.value])));
  }, [data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    if (await action.run(() => apiFetch('/api/Admin/System/Settings', { method: 'PUT', json: values }))) setSaved(true);
  };

  return (
    <Card title="Einstellungen">
      <ErrorBox message={error ?? action.error} />
      {data && (
        <form className="form-grid" onSubmit={submit}>
          {data.map((s) => (
            <label key={s.key} className="field">
              <span>{s.description}</span>
              <input value={values[s.key] ?? ''} onChange={(e) => setValues({ ...values, [s.key]: e.target.value })} />
              <small className="muted">Standard: {s.defaultValue}</small>
            </label>
          ))}
          <div className="row gap span-2">
            <button className="btn btn-primary" disabled={action.busy}>
              Speichern
            </button>
            {saved && <span className="muted">Gespeichert.</span>}
          </div>
        </form>
      )}
    </Card>
  );
}

const countLabels: Record<string, string> = {
  users: 'Nutzer',
  greenAreas: 'Grünflächen',
  trees: 'Bäume',
  inspections: 'Kontrollen',
  images: 'Fotos',
  shareLinks: 'Kunden-Links',
  aiUsageEvents: 'KI-Aufrufe',
  invoices: 'Rechnungen',
};

function uptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d} T ${h} Std` : h > 0 ? `${h} Std ${m} Min` : `${m} Min`;
}
