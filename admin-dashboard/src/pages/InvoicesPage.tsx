import { useState, type FormEvent } from 'react';
import { apiFetch, downloadFile } from '../api/client';
import type { Invoice, UserRow } from '../api/types';
import { Badge, Card, Drawer, Empty, ErrorBox, Field, Kpi, Loading, PageHeader, useAction, useApi, type BadgeTone } from '../components/ui';
import { date, eurosToCents, fromDateInput, label, money } from '../format';

interface InvoiceList {
  summary: { openCents: number; overdueCents: number; paidThisMonthCents: number; paidTotalCents: number; drafts: number };
  invoices: { invoice: Invoice; username: string; email: string; grossCents: number }[];
}

const tone: Record<string, BadgeTone> = { paid: 'good', open: 'warn', draft: 'neutral', void: 'neutral' };

export default function InvoicesPage() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi<InvoiceList>(`/api/Admin/Invoices${status ? `?status=${status}` : ''}`);
  const action = useAction();
  const [creating, setCreating] = useState(false);
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [notice, setNotice] = useState<string | null>(null);

  const generate = async () => {
    const [year, m] = month.split('-').map(Number);
    let result: { created: number; skipped: number } | undefined;
    if (await action.run(async () => (result = await apiFetch('/api/Admin/Invoices/Generate', { method: 'POST', json: { year, month: m } })))) {
      setNotice(`${result?.created ?? 0} Entwürfe erzeugt, ${result?.skipped ?? 0} gab es schon.`);
      reload();
    }
  };

  const setInvoiceStatus = async (invoice: Invoice, next: string) => {
    if (next === 'void' && !window.confirm(`Rechnung ${invoice.number} stornieren?`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/Invoices/${invoice.id}/Status`, { method: 'PUT', json: { status: next } }))) reload();
  };

  const remove = async (invoice: Invoice) => {
    if (!window.confirm(`Entwurf ${invoice.number} löschen?`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/Invoices/${invoice.id}`, { method: 'DELETE' }))) reload();
  };

  return (
    <>
      <PageHeader
        title="Rechnungen"
        subtitle="Rechnungsdaten aus den Abos. Ohne Zahlungsanbieter: Versand und Zahlungseingang trägst du hier ein."
        actions={
          <>
            <button type="button" className="btn" onClick={() => action.run(() => downloadFile('/api/Admin/Invoices/Export', 'bms-rechnungen.csv'))}>
              CSV exportieren
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              Rechnung anlegen
            </button>
          </>
        }
      />
      <ErrorBox message={error ?? action.error} />
      {notice && (
        <div className="alert alert-good" role="status">
          {notice}
        </div>
      )}
      {data && (
        <div className="kpi-grid">
          <Kpi label="Offen" value={money(data.summary.openCents)} />
          <Kpi label="Überfällig" value={money(data.summary.overdueCents)} tone={data.summary.overdueCents > 0 ? 'danger' : undefined} />
          <Kpi label="Bezahlt diesen Monat" value={money(data.summary.paidThisMonthCents)} />
          <Kpi label="Bezahlt gesamt" value={money(data.summary.paidTotalCents)} />
          <Kpi label="Entwürfe" value={data.summary.drafts} />
        </div>
      )}
      <Card
        title="Monatsrechnungen erzeugen"
        actions={
          <div className="row gap">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Monat" />
            <button type="button" className="btn" disabled={action.busy} onClick={generate}>
              Entwürfe erzeugen
            </button>
          </div>
        }
      >
        <p className="muted small">Legt für jedes aktive, zahlende Abo einen Entwurf an (Jahresabos im Startmonat). Schon vorhandene Rechnungen für den Monat werden übersprungen.</p>
      </Card>
      <div className="chips" role="group" aria-label="Status">
        {['', 'draft', 'open', 'paid', 'void'].map((s) => (
          <button key={s} type="button" className={`chip ${status === s ? 'active' : ''}`} aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s ? label(s) : 'Alle'}
          </button>
        ))}
      </div>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.invoices.length ? (
          <Empty>Keine Rechnungen.</Empty>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Nummer</th>
                  <th>Kunde</th>
                  <th>Leistung</th>
                  <th>Fällig</th>
                  <th className="num">Netto</th>
                  <th className="num">Brutto</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.invoices.map(({ invoice: i, username, grossCents }) => (
                  <tr key={i.id}>
                    <td className="mono">{i.number}</td>
                    <td>{username}</td>
                    <td className="wrap">{i.description}</td>
                    <td className="nowrap">{date(i.dueAt)}</td>
                    <td className="num">{money(i.amountCents, i.currency)}</td>
                    <td className="num">{money(grossCents, i.currency)}</td>
                    <td>
                      <Badge tone={tone[i.status]}>{label(i.status)}</Badge>
                    </td>
                    <td className="right nowrap">
                      {i.status === 'draft' && (
                        <>
                          <button type="button" className="btn small" onClick={() => setInvoiceStatus(i, 'open')}>
                            Ausstellen
                          </button>
                          <button type="button" className="btn btn-danger-ghost small" onClick={() => remove(i)}>
                            Löschen
                          </button>
                        </>
                      )}
                      {i.status === 'open' && (
                        <>
                          <button type="button" className="btn small" onClick={() => setInvoiceStatus(i, 'paid')}>
                            Bezahlt
                          </button>
                          <button type="button" className="btn btn-danger-ghost small" onClick={() => setInvoiceStatus(i, 'void')}>
                            Stornieren
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {creating && (
        <InvoiceForm
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </>
  );
}

function InvoiceForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const users = useApi<UserRow[]>('/api/Admin/Users');
  const action = useAction();
  const today = new Date().toISOString().slice(0, 10);
  const [userId, setUserId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [tax, setTax] = useState('19');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState('draft');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await action.run(() =>
      apiFetch('/api/Admin/Invoices', {
        method: 'POST',
        json: {
          userId: Number(userId),
          description,
          amountCents: eurosToCents(amount),
          taxRatePercent: Number(tax.replace(',', '.')),
          periodStart: fromDateInput(from),
          periodEnd: fromDateInput(to),
          status,
        },
      }),
    );
    if (ok) onSaved();
  };

  return (
    <Drawer title="Rechnung anlegen" onClose={onClose}>
      <ErrorBox message={users.error ?? action.error} />
      <form className="form-grid" onSubmit={submit}>
        <Field label="Kunde">
          <select value={userId} onChange={(e) => setUserId(e.target.value)} required>
            <option value="">Bitte wählen</option>
            {users.data?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.username} (#{u.id})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="draft">Entwurf</option>
            <option value="open">Offen</option>
            <option value="paid">Bezahlt</option>
          </select>
        </Field>
        <Field label="Leistung">
          <input value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="z. B. Einrichtung und Datenimport" />
        </Field>
        <Field label="Betrag (€, netto)">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label="USt %">
          <input inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />
        </Field>
        <span />
        <Field label="Zeitraum von">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="bis">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <div className="span-2">
          <button className="btn btn-primary" disabled={action.busy}>
            Anlegen
          </button>
        </div>
      </form>
    </Drawer>
  );
}
