import { useState, type FormEvent } from 'react';
import { apiFetch } from '../api/client';
import type { Plan, PlanRow } from '../api/types';
import { Badge, Card, Drawer, ErrorBox, Field, Loading, PageHeader, useAction, useApi } from '../components/ui';
import { centsToEuros, eurosToCents, limit, money, number, optionalInt } from '../format';

export default function PlansPage() {
  const { data, error, loading, reload } = useApi<PlanRow[]>('/api/Admin/Plans');
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const action = useAction();

  const remove = async (plan: Plan) => {
    if (!window.confirm(`Tarif „${plan.name}“ löschen?`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/Plans/${plan.id}`, { method: 'DELETE' }))) reload();
  };

  return (
    <>
      <PageHeader
        title="Tarife"
        subtitle="Preise, Grenzen und enthaltene Funktionen. Die App liest Tarif und Grenzen über /api/Features."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            Neuer Tarif
          </button>
        }
      />
      <ErrorBox message={error ?? action.error} />
      {loading && !data && <Loading />}
      <div className="plan-grid">
        {data?.map(({ plan, subscribers, mrrCents }) => (
          <Card key={plan.id} className={plan.isActive ? '' : 'is-muted'}>
            <div className="row between">
              <h2>{plan.name}</h2>
              <div className="row gap">
                {plan.isDefault && <Badge tone="accent">Standard</Badge>}
                {!plan.isActive && <Badge>Inaktiv</Badge>}
              </div>
            </div>
            <p className="muted small">{plan.description}</p>
            <p className="price">
              {money(plan.priceMonthlyCents, plan.currency)}
              <span className="muted"> / Monat</span>
            </p>
            <p className="muted small">{money(plan.priceYearlyCents, plan.currency)} / Jahr</p>
            <dl className="facts compact">
              <dt>Bäume</dt>
              <dd>{limit(plan.maxTrees)}</dd>
              <dt>Grünflächen</dt>
              <dd>{limit(plan.maxGreenAreas)}</dd>
              <dt>KI / Monat</dt>
              <dd>{limit(plan.maxAiRequestsPerMonth)}</dd>
              <dt>Speicher</dt>
              <dd>{plan.maxStorageMb == null ? 'unbegrenzt' : `${number(plan.maxStorageMb)} MB`}</dd>
              <dt>Kunden-Links</dt>
              <dd>{limit(plan.maxShareLinks)}</dd>
            </dl>
            <div className="chips">
              {plan.features
                .split(',')
                .filter(Boolean)
                .map((f) => (
                  <span key={f} className="chip static">
                    {f}
                  </span>
                ))}
            </div>
            <div className="plan-foot">
              <span>
                <strong>{subscribers}</strong> Abos · <strong>{money(mrrCents)}</strong> MRR
              </span>
              <div className="row gap">
                <button type="button" className="btn small" onClick={() => setEditing(plan)}>
                  Bearbeiten
                </button>
                {!plan.isDefault && subscribers === 0 && (
                  <button type="button" className="btn btn-danger-ghost small" onClick={() => remove(plan)}>
                    Löschen
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
      {editing && (
        <PlanForm
          plan={editing === 'new' ? null : editing}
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

function PlanForm({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => void }) {
  const action = useAction();
  const [f, setF] = useState({
    key: plan?.key ?? '',
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    monthly: centsToEuros(plan?.priceMonthlyCents ?? 0),
    yearly: centsToEuros(plan?.priceYearlyCents ?? 0),
    maxTrees: plan?.maxTrees?.toString() ?? '',
    maxGreenAreas: plan?.maxGreenAreas?.toString() ?? '',
    maxAi: plan?.maxAiRequestsPerMonth?.toString() ?? '',
    maxStorage: plan?.maxStorageMb?.toString() ?? '',
    maxShareLinks: plan?.maxShareLinks?.toString() ?? '',
    features: plan?.features ?? '',
    isActive: plan?.isActive ?? true,
    isDefault: plan?.isDefault ?? false,
    sortOrder: String(plan?.sortOrder ?? 0),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      key: f.key.trim(),
      name: f.name.trim(),
      description: f.description,
      priceMonthlyCents: eurosToCents(f.monthly),
      priceYearlyCents: eurosToCents(f.yearly),
      currency: 'EUR',
      maxTrees: optionalInt(f.maxTrees),
      maxGreenAreas: optionalInt(f.maxGreenAreas),
      maxAiRequestsPerMonth: optionalInt(f.maxAi),
      maxStorageMb: optionalInt(f.maxStorage),
      maxShareLinks: optionalInt(f.maxShareLinks),
      features: f.features,
      isActive: f.isActive,
      isDefault: f.isDefault,
      sortOrder: Number(f.sortOrder) || 0,
    };
    const ok = await action.run(() => apiFetch(plan ? `/api/Admin/Plans/${plan.id}` : '/api/Admin/Plans', { method: plan ? 'PUT' : 'POST', json: body }));
    if (ok) onSaved();
  };

  return (
    <Drawer title={plan ? `Tarif „${plan.name}“` : 'Neuer Tarif'} onClose={onClose}>
      <ErrorBox message={action.error} />
      <form className="form-grid" onSubmit={submit}>
        <Field label="Name">
          <input value={f.name} onChange={set('name')} required />
        </Field>
        <Field label="Schlüssel" hint="z. B. pro, klein geschrieben">
          <input value={f.key} onChange={set('key')} required pattern="[a-z0-9][a-z0-9_.\-]*" />
        </Field>
        <Field label="Beschreibung">
          <input value={f.description} onChange={set('description')} />
        </Field>
        <Field label="Reihenfolge">
          <input type="number" value={f.sortOrder} onChange={set('sortOrder')} />
        </Field>
        <Field label="Preis pro Monat (€, netto)">
          <input inputMode="decimal" value={f.monthly} onChange={set('monthly')} />
        </Field>
        <Field label="Preis pro Jahr (€, netto)">
          <input inputMode="decimal" value={f.yearly} onChange={set('yearly')} />
        </Field>
        <p className="muted small span-2">Grenzen: leer lassen = unbegrenzt.</p>
        <Field label="Max. Bäume">
          <input type="number" min={0} value={f.maxTrees} onChange={set('maxTrees')} />
        </Field>
        <Field label="Max. Grünflächen">
          <input type="number" min={0} value={f.maxGreenAreas} onChange={set('maxGreenAreas')} />
        </Field>
        <Field label="KI-Auswertungen pro Monat">
          <input type="number" min={0} value={f.maxAi} onChange={set('maxAi')} />
        </Field>
        <Field label="Speicher (MB)">
          <input type="number" min={0} value={f.maxStorage} onChange={set('maxStorage')} />
        </Field>
        <Field label="Kunden-Links">
          <input type="number" min={0} value={f.maxShareLinks} onChange={set('maxShareLinks')} />
        </Field>
        <Field label="Funktionen" hint="Kommagetrennt, z. B. pdf-export,ai-suggestions">
          <input value={f.features} onChange={set('features')} />
        </Field>
        <label className="check span-2">
          <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Aktiv (für neue Abos wählbar)
        </label>
        <label className="check span-2">
          <input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Standardtarif für Nutzer ohne Abo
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
