import { useState, type FormEvent } from 'react';
import { apiFetch } from '../api/client';
import type { Announcement } from '../api/types';
import { Badge, Card, Drawer, Empty, ErrorBox, Field, Loading, PageHeader, useAction, useApi, type BadgeTone } from '../components/ui';
import { date, fromDateInput, label, toDateInput } from '../format';

const levelTone: Record<string, BadgeTone> = { info: 'neutral', feature: 'accent', warning: 'warn', maintenance: 'danger' };

function state(a: Announcement): { text: string; tone: BadgeTone } {
  const now = Date.now();
  if (!a.isPublished) return { text: 'Entwurf', tone: 'neutral' };
  if (a.startsAt && new Date(a.startsAt).getTime() > now) return { text: 'Geplant', tone: 'accent' };
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return { text: 'Beendet', tone: 'neutral' };
  return { text: 'Live', tone: 'good' };
}

export default function AnnouncementsPage() {
  const { data, error, loading, reload } = useApi<Announcement[]>('/api/Admin/Announcements');
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const action = useAction();

  const remove = async (a: Announcement) => {
    if (!window.confirm(`Ankündigung „${a.title}“ löschen?`)) return;
    if (await action.run(() => apiFetch(`/api/Admin/Announcements/${a.id}`, { method: 'DELETE' }))) reload();
  };

  return (
    <>
      <PageHeader
        title="Ankündigungen"
        subtitle="Hinweise für die App, z. B. neue Funktionen oder Wartung. Die App fragt GET /api/Announcements/Active ab."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            Neue Ankündigung
          </button>
        }
      />
      <ErrorBox message={error ?? action.error} />
      {loading && !data && <Loading />}
      {data && !data.length && (
        <Card>
          <Empty>Noch keine Ankündigungen.</Empty>
        </Card>
      )}
      <div className="stack">
        {data?.map((a) => {
          const s = state(a);
          return (
            <Card key={a.id}>
              <div className="row between wrap gap">
                <div className="row gap wrap">
                  <Badge tone={s.tone}>{s.text}</Badge>
                  <Badge tone={levelTone[a.level]}>{label(a.level)}</Badge>
                  {a.planKeys && <Badge>Tarife: {a.planKeys}</Badge>}
                  <span className="muted small">
                    {a.startsAt ? `ab ${date(a.startsAt)}` : 'sofort'}
                    {a.endsAt ? ` bis ${date(a.endsAt)}` : ''}
                  </span>
                </div>
                <div className="row gap">
                  <button type="button" className="btn small" onClick={() => setEditing(a)}>
                    Bearbeiten
                  </button>
                  <button type="button" className="btn btn-danger-ghost small" onClick={() => remove(a)}>
                    Löschen
                  </button>
                </div>
              </div>
              <h2 className="announcement-title">{a.title}</h2>
              <p className="pre">{a.body}</p>
            </Card>
          );
        })}
      </div>
      {editing && (
        <AnnouncementForm
          item={editing === 'new' ? null : editing}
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

function AnnouncementForm({ item, onClose, onSaved }: { item: Announcement | null; onClose: () => void; onSaved: () => void }) {
  const action = useAction();
  const [title, setTitle] = useState(item?.title ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [level, setLevel] = useState(item?.level ?? 'feature');
  const [published, setPublished] = useState(item?.isPublished ?? false);
  const [startsAt, setStartsAt] = useState(toDateInput(item?.startsAt));
  const [endsAt, setEndsAt] = useState(toDateInput(item?.endsAt));
  const [planKeys, setPlanKeys] = useState(item?.planKeys ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const json = { title, body, level, isPublished: published, startsAt: fromDateInput(startsAt), endsAt: fromDateInput(endsAt), planKeys };
    if (await action.run(() => apiFetch(item ? `/api/Admin/Announcements/${item.id}` : '/api/Admin/Announcements', { method: item ? 'PUT' : 'POST', json }))) onSaved();
  };

  return (
    <Drawer title={item ? 'Ankündigung bearbeiten' : 'Neue Ankündigung'} onClose={onClose}>
      <ErrorBox message={action.error} />
      <form className="form-grid" onSubmit={submit}>
        <Field label="Titel">
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </Field>
        <Field label="Art">
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {['feature', 'info', 'warning', 'maintenance'].map((l) => (
              <option key={l} value={l}>
                {label(l)}
              </option>
            ))}
          </select>
        </Field>
        <label className="field span-2">
          <span>Text</span>
          <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
        </label>
        <Field label="Sichtbar ab">
          <input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </Field>
        <Field label="Sichtbar bis">
          <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
        </Field>
        <Field label="Nur Tarife" hint="Kommagetrennt, leer = alle">
          <input value={planKeys} onChange={(e) => setPlanKeys(e.target.value)} />
        </Field>
        <span />
        <label className="check span-2">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Veröffentlicht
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
