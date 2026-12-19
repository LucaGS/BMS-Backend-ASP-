import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { downloadFile } from '../api/client';
import type { UserRow } from '../api/types';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, useAction, useApi } from '../components/ui';
import { bytes, label, limit, money, number, relative } from '../format';
import { UserDrawer } from './UserDrawer';

const filters = [
  { value: '', label: 'Alle' },
  { value: 'paying', label: 'Zahlend' },
  { value: 'trialing', label: 'Testphase' },
  { value: 'over-limit', label: 'Über Grenze' },
  { value: 'inactive', label: 'Inaktiv (60 T)' },
  { value: 'suspended', label: 'Gesperrt' },
  { value: 'admins', label: 'Admins' },
];

export default function UsersPage() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') ?? '';
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const { data, error, loading, reload } = useApi<UserRow[]>(`/api/Admin/Users?filter=${encodeURIComponent(filter)}`);
  const exportAction = useAction();

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!data || !term) return data ?? [];
    return data.filter((u) => u.username.toLowerCase().includes(term) || u.email.toLowerCase().includes(term) || String(u.id) === term);
  }, [data, search]);

  return (
    <>
      <PageHeader
        title="Nutzer"
        subtitle="Konten, Tarife, Nutzung und Grenzen"
        actions={
          <button type="button" className="btn" disabled={exportAction.busy} onClick={() => exportAction.run(() => downloadFile('/api/Admin/Users/Export', 'bms-nutzer.csv'))}>
            CSV exportieren
          </button>
        }
      />
      <div className="toolbar">
        <input type="search" placeholder="Name, E-Mail oder ID suchen" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Nutzer suchen" />
        <div className="chips" role="group" aria-label="Filter">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              className={`chip ${filter === f.value ? 'active' : ''}`}
              aria-pressed={filter === f.value}
              onClick={() => setParams(f.value ? { filter: f.value } : {})}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <ErrorBox message={error ?? exportAction.error} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !rows.length ? (
          <Empty>Keine Nutzer gefunden.</Empty>
        ) : (
          <div className="table-scroll">
            <table className="table hover">
              <thead>
                <tr>
                  <th>Nutzer</th>
                  <th>Tarif</th>
                  <th className="num">MRR</th>
                  <th className="num">Bäume</th>
                  <th className="num">Kontrollen</th>
                  <th className="num">Speicher</th>
                  <th className="num">KI (Monat)</th>
                  <th>Zuletzt aktiv</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} onClick={() => setSelected(u.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSelected(u.id)}>
                    <td>
                      <div className="user-cell">
                        <strong>{u.username}</strong>
                        {u.role === 'Admin' && <Badge tone="accent">Admin</Badge>}
                        {u.isSuspended && <Badge tone="danger">Gesperrt</Badge>}
                        {u.overLimit.length > 0 && <Badge tone="warn">Über Grenze</Badge>}
                      </div>
                      <span className="muted small">
                        #{u.id} · {u.email || 'ohne E-Mail'}
                      </span>
                    </td>
                    <td>
                      {u.planName}
                      <div className="muted small">{label(u.subscriptionStatus)}</div>
                    </td>
                    <td className="num">{u.monthlyRevenueCents ? money(u.monthlyRevenueCents) : '–'}</td>
                    <td className="num">
                      {number(u.trees)}
                      <div className="muted small">von {limit(u.limits.maxTrees)}</div>
                    </td>
                    <td className="num">{number(u.inspections)}</td>
                    <td className="num">{bytes(u.storageBytes)}</td>
                    <td className="num">
                      {number(u.aiRequestsThisMonth)}
                      <div className="muted small">von {limit(u.limits.maxAiRequestsPerMonth)}</div>
                    </td>
                    <td className="nowrap">{relative(u.lastActivityAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {selected != null && (
        <UserDrawer
          userId={selected}
          onClose={() => setSelected(null)}
          onChanged={reload}
        />
      )}
    </>
  );
}
