import { useState, type FormEvent } from 'react';
import { apiFetch } from '../api/client';
import type { FeatureFlag } from '../api/types';
import { Badge, Card, Drawer, Empty, ErrorBox, Field, Loading, PageHeader, useAction, useApi } from '../components/ui';
import { dateTime } from '../format';

export default function FeatureFlagsPage() {
  const { data, error, loading, reload } = useApi<FeatureFlag[]>('/api/Admin/FeatureFlags');
  const [editing, setEditing] = useState<FeatureFlag | 'new' | null>(null);
  const action = useAction();

  const save = (flag: FeatureFlag, patch: Partial<FeatureFlag>) =>
    action.run(() => apiFetch(`/api/Admin/FeatureFlags/${flag.id}`, { method: 'PUT', json: { ...flag, ...patch } })).then((ok) => ok && reload());

  const remove = async (flag: FeatureFlag) => {
    if (!window.confirm(`Feature-Flag „${flag.key}“ löschen?`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/FeatureFlags/${flag.id}`, { method: 'DELETE' }))) reload();
  };

  return (
    <>
      <PageHeader
        title="Feature-Flags"
        subtitle="Funktionen schrittweise freischalten: für alle, bestimmte Tarife, einzelne Nutzer oder einen Prozentsatz. Die App fragt GET /api/Features ab."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            Neues Flag
          </button>
        }
      />
      <ErrorBox message={error ?? action.error} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.length ? (
          <Empty>Noch keine Feature-Flags. Lege eins an, sobald die App eine Funktion hinter einem Schalter hat.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Schlüssel</th>
                <th>Zielgruppe</th>
                <th>Geändert</th>
                <th>An</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((f) => (
                <tr key={f.id}>
                  <td>
                    <span className="mono">{f.key}</span>
                    <div className="muted small">{f.description}</div>
                  </td>
                  <td>
                    <div className="row gap wrap">
                      <Badge>{f.rolloutPercent} %</Badge>
                      {f.planKeys && <Badge tone="accent">Tarife: {f.planKeys}</Badge>}
                      {f.userIds && <Badge tone="accent">Nutzer: {f.userIds}</Badge>}
                    </div>
                  </td>
                  <td className="nowrap">{dateTime(f.updatedAt)}</td>
                  <td>
                    <label className="switch">
                      <input type="checkbox" checked={f.enabled} disabled={action.busy} onChange={(e) => save(f, { enabled: e.target.checked })} aria-label={`${f.key} ein- oder ausschalten`} />
                      <span />
                    </label>
                  </td>
                  <td className="right nowrap">
                    <button type="button" className="btn small" onClick={() => setEditing(f)}>
                      Bearbeiten
                    </button>
                    <button type="button" className="btn btn-danger-ghost small" onClick={() => remove(f)}>
                      Löschen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {editing && (
        <FlagForm
          flag={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function FlagForm({ flag, onClose, onSaved }: { flag: FeatureFlag | null; onClose: () => void; onSaved: () => void }) {
  const action = useAction();
  const [key, setKey] = useState(flag?.key ?? '');
  const [description, setDescription] = useState(flag?.description ?? '');
  const [enabled, setEnabled] = useState(flag?.enabled ?? false);
  const [rollout, setRollout] = useState(String(flag?.rolloutPercent ?? 100));
  const [planKeys, setPlanKeys] = useState(flag?.planKeys ?? '');
  const [userIds, setUserIds] = useState(flag?.userIds ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { key: key.trim(), description, enabled, rolloutPercent: Number(rollout), planKeys, userIds };
    if (await action.run(() => apiFetch(flag ? `/api/Admin/FeatureFlags/${flag.id}` : '/api/Admin/FeatureFlags', { method: flag ? 'PUT' : 'POST', json: body }))) onSaved();
  };

  return (
    <Drawer title={flag ? `Flag „${flag.key}“` : 'Neues Feature-Flag'} onClose={onClose}>
      <ErrorBox message={action.error} />
      <form className="form-grid" onSubmit={submit}>
        <Field label="Schlüssel" hint="z. B. new-report-layout">
          <input value={key} onChange={(e) => setKey(e.target.value)} required pattern="[a-z0-9][a-z0-9_.\-]*" />
        </Field>
        <Field label={`Rollout: ${rollout} %`} hint="Fester Anteil der Nutzer, bleibt beim Ändern stabil">
          <input type="range" min={0} max={100} step={5} value={rollout} onChange={(e) => setRollout(e.target.value)} />
        </Field>
        <Field label="Beschreibung">
          <input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Nur Tarife" hint="Kommagetrennt, leer = alle">
          <input value={planKeys} onChange={(e) => setPlanKeys(e.target.value)} placeholder="pro,business" />
        </Field>
        <Field label="Immer für Nutzer-IDs" hint="Kommagetrennt, z. B. für Beta-Tester">
          <input value={userIds} onChange={(e) => setUserIds(e.target.value)} placeholder="3,17" />
        </Field>
        <span />
        <label className="check span-2">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Eingeschaltet
        </label>
        <div className="span-2">
          <button className="btn btn-primary" disabled={action.busy}>
            Speichern
          </button>
        </div>
      </form>
    </Drawer>
  );
}
