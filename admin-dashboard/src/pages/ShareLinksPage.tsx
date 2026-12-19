import { useState } from 'react';
import { apiFetch } from '../api/client';
import type { ShareLinkRow } from '../api/types';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Segmented, useAction, useApi } from '../components/ui';
import { date, dateTime, label, number } from '../format';

export default function ShareLinksPage() {
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const { data, error, loading, reload } = useApi<ShareLinkRow[]>(`/api/Admin/ShareLinks?includeInactive=${scope === 'all'}`);
  const action = useAction();

  const revoke = async (link: ShareLinkRow) => {
    if (!window.confirm(`Kunden-Link für „${link.greenAreaName}“ von ${link.username} widerrufen? Der Kunde sieht die Fläche danach nicht mehr.`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/ShareLinks/${link.id}`, { method: 'DELETE' }))) reload();
  };

  return (
    <>
      <PageHeader
        title="Kunden-Links"
        subtitle="Öffentliche Ansichten von Grünflächen. Den geheimen Link zeigt das Dashboard bewusst nicht an."
        actions={<Segmented label="Anzeigen" value={scope} onChange={setScope} options={[{ value: 'active', label: 'Aktiv' }, { value: 'all', label: 'Alle' }]} />}
      />
      <ErrorBox message={error ?? action.error} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.length ? (
          <Empty>Keine Kunden-Links.</Empty>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Grünfläche</th>
                  <th>Nutzer</th>
                  <th>Status</th>
                  <th>Erstellt</th>
                  <th>Läuft ab</th>
                  <th>Zuletzt geöffnet</th>
                  <th className="num">Aufrufe</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((l) => (
                  <tr key={l.id}>
                    <td>{l.greenAreaName || `#${l.greenAreaId}`}</td>
                    <td>{l.username || `#${l.userId}`}</td>
                    <td>
                      <Badge tone={l.status === 'active' ? 'good' : 'neutral'}>{label(l.status)}</Badge>
                    </td>
                    <td>{date(l.createdAt)}</td>
                    <td>{l.expiresAt ? date(l.expiresAt) : 'unbefristet'}</td>
                    <td>{dateTime(l.lastAccessedAt)}</td>
                    <td className="num">{number(l.accessCount)}</td>
                    <td className="right">
                      {l.status === 'active' && (
                        <button type="button" className="btn btn-danger-ghost small" disabled={action.busy} onClick={() => revoke(l)}>
                          Widerrufen
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
