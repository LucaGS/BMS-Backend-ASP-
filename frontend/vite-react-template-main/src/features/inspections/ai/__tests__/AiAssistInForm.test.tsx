import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/test-utils';
import InspectionForm from '../../forms/InspectionForm';
import { VITALITY_OPTIONS } from '@/entities/inspection';
import { loadAiHandoff, saveAiHandoff } from '../aiHandoff';

const fetchMock = vi.spyOn(global, 'fetch');

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const suggestion = {
  model: 'gemini-flash-latest',
  hints: ['Stammfuß auf dem Foto verdeckt.'],
  suggestion: {
    isSafeForTraffic: false,
    developmentalStage: 'Alterungsphase',
    vitality: VITALITY_OPTIONS[2],
    description: 'Totholz in der Krone.',
    newInspectionIntervall: null,
    measureDeadline: 'Innerhalb von 4 Wochen',
    suggestedMeasures: ['Totholzentfernung', 'Eingehende Untersuchung'],
    crownInspection: { notes: '', findings: [{ key: 'deadwood', label: 'Totholz', description: 'bis 5 cm', source: 'sprache' }] },
    trunkInspection: { notes: '', findings: [] },
    stemBaseInspection: { notes: '', findings: [] },
  },
};

type Options = { available?: boolean; analyze?: () => Response; images?: unknown[] };

const mockApi = ({ available = true, analyze = () => jsonResponse(suggestion), images = [] }: Options = {}) => {
  const measures = [{ id: 7, measureName: 'Totholzentfernung', description: '' }];
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/InspectionSuggestions/Status')) return jsonResponse({ available });
    if (url.endsWith('/api/InspectionSuggestions/Analyze')) return analyze();
    if (url.includes('/api/Images/GetImages/')) return jsonResponse(images);
    if (/\/api\/Images\/\d+\/content$/.test(url)) return new Response(new Blob([new Uint8Array([1])]), { status: 200 });
    if (url.endsWith('/api/ArboriculturalMeasures/Create')) {
      measures.push({ id: 8, measureName: JSON.parse(String(init?.body)).measureName, description: '' });
      return jsonResponse({ id: 8 });
    }
    if (url.endsWith('/api/ArboriculturalMeasures/GetAll')) return jsonResponse(measures);
    if (init?.method === 'POST') return jsonResponse({ id: 1 });
    return jsonResponse([]);
  });
};

const callsTo = (path: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path));

describe('KI-Assistent im Kontrollformular', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('is hidden when the AI is not set up', async () => {
    mockApi({ available: false });
    render(<InspectionForm treeId={5} />);
    await waitFor(() => expect(callsTo('/api/InspectionSuggestions/Status')).toHaveLength(1));
    expect(screen.queryByText(/foto und diktat auswerten/i)).not.toBeInTheDocument();
  });

  it('sends dictation and photo, shows the suggestion and fills the form only after confirmation', async () => {
    mockApi();
    render(<InspectionForm treeId={5} />);

    await userEvent.click(await screen.findByRole('button', { name: /foto und diktat auswerten/i }));
    await userEvent.type(screen.getByLabelText(/befund \(diktiert oder getippt\)/i), 'Totholz in der Krone bis 5 cm');
    const photo = new File([new Uint8Array([1, 2, 3])], 'baum.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByTestId('ai-photo-input'), photo);
    expect(await screen.findByAltText('Foto 1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^auswerten$/i }));
    expect(await screen.findByText(/vorschlag der ki/i)).toBeInTheDocument();
    expect(screen.getByText(/stammfuß auf dem foto verdeckt/i)).toBeInTheDocument();

    const [, analyzeInit] = callsTo('/api/InspectionSuggestions/Analyze')[0];
    const sent = analyzeInit?.body as FormData;
    expect(sent.get('TreeId')).toBe('5');
    expect(sent.get('Transcript')).toBe('Totholz in der Krone bis 5 cm');
    expect(sent.getAll('Images')).toHaveLength(1);

    // Noch nichts übernommen.
    expect(screen.getByLabelText(/vitalität/i)).toHaveValue(VITALITY_OPTIONS[0]);

    await userEvent.click(screen.getByRole('button', { name: /in formular übernehmen/i }));
    expect(await screen.findByText(/1 befunde übernommen/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/vitalität/i)).toHaveValue(VITALITY_OPTIONS[2]);
    expect(screen.getByLabelText(/entwicklungsstadium/i)).toHaveValue('Alterungsphase');
    // Fehlende Standardmaßnahme wird im Katalog angelegt.
    await waitFor(() => expect(callsTo('/api/ArboriculturalMeasures/Create')).toHaveLength(1));

    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    expect(document.getElementById('crown-deadwood')).toBeChecked();

    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    const saveButton = screen.getByRole('button', { name: /kontrolle speichern/i });
    await waitFor(() => expect(saveButton).toBeEnabled());
    await userEvent.click(saveButton);

    await waitFor(() => expect(callsTo('/api/Inspections/Create')).toHaveLength(1));
    const body = JSON.parse(String(callsTo('/api/Inspections/Create')[0][1]?.body));
    expect(body).toMatchObject({
      isSafeForTraffic: false,
      description: 'Totholz in der Krone.',
      measureDeadline: 'Innerhalb von 4 Wochen',
      crownInspection: expect.objectContaining({ deadwood: true, deadwoodDescription: 'bis 5 cm' }),
    });
    expect(body.arboriculturalMeasureIds).toEqual(expect.arrayContaining([7, 8]));
  });

  it('shows the error text from the server', async () => {
    mockApi({ analyze: () => jsonResponse({ detail: 'Das kostenlose KI-Kontingent ist gerade aufgebraucht.' }, 429) });
    render(<InspectionForm treeId={5} />);

    await userEvent.click(await screen.findByRole('button', { name: /foto und diktat auswerten/i }));
    await userEvent.type(screen.getByLabelText(/befund \(diktiert oder getippt\)/i), 'Totholz');
    await userEvent.click(screen.getByRole('button', { name: /^auswerten$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/kontingent ist gerade aufgebraucht/i);
  });

  it('preselects the photo saved when the tree was created and sends it along', async () => {
    mockApi({
      images: [
        { id: 500, treeId: 5, fileName: 'alt.jpg', contentType: 'image/jpeg', sizeBytes: 1, contentUrl: 'api/Images/500/content' },
        { id: 501, treeId: 5, fileName: 'neu.jpg', contentType: 'image/jpeg', sizeBytes: 1, contentUrl: 'api/Images/501/content' },
      ],
    });
    saveAiHandoff(5, [501]);
    render(<InspectionForm treeId={5} />);

    // Bereich ist schon aufgeklappt, das Foto vom Anlegen ausgewählt.
    const stored = await screen.findAllByRole('button', { pressed: true, name: /gespeichertes foto/i });
    expect(stored).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /gespeichertes foto/i })).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: /^auswerten$/i }));
    expect(await screen.findByText(/vorschlag der ki/i)).toBeInTheDocument();
    const sent = callsTo('/api/InspectionSuggestions/Analyze')[0][1]?.body as FormData;
    expect(sent.getAll('ImageIds')).toEqual(['501']);
    expect(sent.getAll('Images')).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: /in formular übernehmen/i }));
    expect(loadAiHandoff(5)).toEqual([]);
  });
});
