import { useState } from 'react';
import type { AuditEntry } from '../api/types';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, useApi } from '../components/ui';
import { dateTime } from '../format';

const filters = [
  { value: '', label: 'Alle' },
  { value: 'user.', label: 'Nutzer' },
  { value: 'subscription.', label: 'Abos' },
  { value: 'invoice', label: 'Rechnungen' },
  { value: 'plan.', label: 'Tarife' },
  { value: 'flag.', label: 'Flags' },
  { value: 'announcement.', label: 'Ankündigungen' },
  { value: 'sharelink.', label: 'Kunden-Links' },
  { value: 'settings.', label: 'Einstellungen' },
];

export default function AuditLogPage() {
  const [action, setAction] = useState('');
  const { data, error, loading } = useApi<AuditEntry[]>(`/api/Admin/AuditLog?take=500${action ? `&action=${encodeURIComponent(action)}` : ''}`);

  return (
    <>
      <PageHeader title="Audit-Log" subtitle="Wer hat wann welche Admin-Aktion ausgeführt" />
      <div className="chips" role="group" aria-label="Filter">
        {filters.map((f) => (
          <button key={f.value} type="button" className={`chip ${action === f.value ? 'active' : ''}`} aria-pressed={action === f.value} onClick={() => setAction(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox message={error} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.length ? (
          <Empty>Noch keine Einträge.</Empty>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Zeitpunkt</th>
                  <th>Admin</th>
                  <th>Aktion</th>
                  <th>Ziel</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{dateTime(a.createdAt)}</td>
                    <td>{a.adminUsername || (a.adminUserId ? `#${a.adminUserId}` : 'System')}</td>
                    <td>
                      <Badge tone={a.success ? 'accent' : 'danger'}>{a.action}</Badge>
                    </td>
                    <td className="mono">{a.target}</td>
                    <td className="wrap">{a.details}</td>
                    <td className="mono muted">{a.ipAddress}</td>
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
