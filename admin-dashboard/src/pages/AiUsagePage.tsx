import { useState } from 'react';
import type { AiUsage } from '../api/types';
import { BarChart, shortDay } from '../components/BarChart';
import { Badge, Card, Empty, ErrorBox, Kpi, Loading, PageHeader, Segmented, useApi } from '../components/ui';
import { limit, money, number } from '../format';

export default function AiUsagePage() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data, error, loading } = useApi<AiUsage>(`/api/Admin/AiUsage?days=${days}`);

  return (
    <>
      <PageHeader
        title="KI-Nutzung"
        subtitle="Auswertungen per Foto und Diktat. Kosten sind geschätzt (Einstellung unter Systemstatus)."
        actions={<Segmented label="Zeitraum" value={days} onChange={setDays} options={[{ value: '7', label: '7 T' }, { value: '30', label: '30 T' }, { value: '90', label: '90 T' }]} />}
      />
      <ErrorBox message={error} />
      {loading && !data && <Loading />}
      {data && (
        <>
          <div className="kpi-grid">
            <Kpi label="Aufrufe" value={number(data.totals.requests)} hint={data.byKind.map((k) => `${k.kind === 'tree' ? 'Baum' : 'Kontrolle'}: ${k.requests}`).join(' · ')} />
            <Kpi label="Erfolgsquote" value={`${number(data.totals.successRate * 100, 1)} %`} hint={`${data.totals.failures} fehlgeschlagen`} tone={data.totals.successRate < 0.9 ? 'warn' : undefined} />
            <Kpi label="Geschätzte Kosten" value={money(data.totals.estimatedCostCents)} hint={`${number(data.costPerRequestCents, 2)} Cent je Aufruf`} />
            <Kpi label="Ø Dauer" value={`${number(data.totals.avgDurationMs / 1000, 1)} s`} hint={`${number(data.totals.images)} Fotos ausgewertet`} />
            <Kpi label="Nutzer mit KI" value={number(data.totals.uniqueUsers)} />
          </div>
          <Card title="Aufrufe pro Tag">
            <BarChart title="KI-Aufrufe pro Tag" valueLabel="Aufrufe" highlightLabel="Fehlgeschlagen" formatLabel={shortDay} data={data.daily.map((d) => ({ label: d.date, value: d.requests, highlight: d.failures }))} />
          </Card>
          <Card title="Nutzer mit den meisten Aufrufen">
            {!data.topUsers.length ? (
              <Empty>Keine KI-Aufrufe im Zeitraum.</Empty>
            ) : (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Nutzer</th>
                      <th>Tarif</th>
                      <th className="num">Aufrufe</th>
                      <th className="num">Fehler</th>
                      <th className="num">Diesen Monat</th>
                      <th className="num">Kosten</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topUsers.map((u) => (
                      <tr key={u.userId}>
                        <td>{u.username}</td>
                        <td>{u.planName}</td>
                        <td className="num">{number(u.requests)}</td>
                        <td className="num">{number(u.failures)}</td>
                        <td className="num">
                          {number(u.thisMonth)} / {limit(u.monthlyLimit)} {u.monthlyLimit != null && u.thisMonth > u.monthlyLimit && <Badge tone="warn">über Grenze</Badge>}
                        </td>
                        <td className="num">{money(u.estimatedCostCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
