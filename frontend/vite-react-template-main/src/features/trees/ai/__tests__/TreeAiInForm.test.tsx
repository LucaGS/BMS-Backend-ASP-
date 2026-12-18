import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/test-utils';
import TreeForm from '@/features/trees/forms/TreeForm';
import { loadAiHandoff } from '@/features/inspections/ai/aiHandoff';

vi.mock('@/features/trees/components/TreeLocationPicker', () => ({
  default: () => <div data-testid="tree-location-picker">LocationPicker</div>,
}));

const fetchMock = vi.spyOn(global, 'fetch');

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const treeSuggestion = {
  model: 'gemini-flash-latest',
  hints: ['Höhe vom Foto geschätzt.'],
  suggestion: {
    species: 'Stieleiche (Quercus robur)',
    speciesCertainty: 'diktiert',
    number: 12,
    treeSizeMeters: 18,
    treeSizeEstimated: true,
    crownDiameterMeters: null,
    crownDiameterEstimated: false,
    numberOfTrunks: 1,
    trunkDiametersCm: [38.2],
    trafficSafetyExpectation: 'Höher',
  },
};

const mockApi = () =>
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/Trees/GetLastCreatedTree')) return new Response('null', { status: 404 });
    if (url.endsWith('/api/InspectionSuggestions/Status')) return jsonResponse({ available: true });
    if (url.endsWith('/api/TreeSuggestions/Analyze')) return jsonResponse(treeSuggestion);
    if (url.endsWith('/api/Trees/Create')) return jsonResponse({ id: 77, greenAreaId: 3, number: 12, species: 'Stieleiche (Quercus robur)' });
    if (url.endsWith('/api/Images/CreateImage')) return jsonResponse({ id: 501, treeId: 77, contentUrl: 'api/Images/501/content' });
    return jsonResponse(null, 404);
  });

const callsTo = (path: string) => fetchMock.mock.calls.filter(([url]) => String(url).endsWith(path));

describe('KI im Formular Baum anlegen', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    sessionStorage.clear();
  });

  it('fills the form from photo and dictation and saves the photo for the first inspection', async () => {
    mockApi();
    const onTreeCreated = vi.fn();
    render(<TreeForm greenAreaId={3} defaultCenter={[49.1, 8.4]} onTreeCreated={onTreeCreated} />);

    await userEvent.click(await screen.findByRole('button', { name: /baum per foto und diktat erfassen/i }));
    await userEvent.type(screen.getByLabelText(/beschreibung \(diktiert oder getippt\)/i), 'Nummer 12, Stieleiche, Umfang 1,20');
    const photo = new File([new Uint8Array([1, 2, 3])], 'baum.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByTestId('ai-photo-input'), photo);
    expect(await screen.findByAltText('Foto 1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^auswerten$/i }));
    expect(await screen.findByText(/vorschlag der ki/i)).toBeInTheDocument();
    expect(screen.getByText(/18 \(geschätzt\)/)).toBeInTheDocument();

    const [, analyzeInit] = callsTo('/api/TreeSuggestions/Analyze')[0];
    const sent = analyzeInit?.body as FormData;
    expect(sent.get('GreenAreaId')).toBe('3');
    expect(sent.get('Transcript')).toBe('Nummer 12, Stieleiche, Umfang 1,20');
    expect(sent.getAll('Images')).toHaveLength(1);

    // Nichts wird ohne Bestätigung übernommen.
    expect(screen.getByLabelText(/^art$/i)).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: /in formular übernehmen/i }));
    expect(screen.getByLabelText(/^art$/i)).toHaveValue('Stieleiche (Quercus robur)');
    expect(screen.getByLabelText(/^nummer$/i)).toHaveValue(12);

    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    expect(screen.getByLabelText(/baumhöhe/i)).toHaveValue(18);
    expect(screen.getByLabelText(/sicherheitserwartung/i)).toHaveValue('Höher');
    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    expect(screen.getByLabelText(/stammdurchmesser 1/i)).toHaveValue(38.2);

    const submitButton = await screen.findByRole('button', { name: /^baum anlegen$/i });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await userEvent.click(submitButton);

    await waitFor(() => expect(onTreeCreated).toHaveBeenCalled());
    const uploads = callsTo('/api/Images/CreateImage');
    expect(uploads).toHaveLength(1);
    expect(JSON.parse(String(uploads[0][1]?.body))).toMatchObject({ treeId: 77, contentType: 'image/jpeg' });
    expect(loadAiHandoff(77)).toEqual([501]);
  });

  it('does not save the photo when the inspector opts out', async () => {
    mockApi();
    const onTreeCreated = vi.fn();
    render(<TreeForm greenAreaId={3} defaultCenter={[49.1, 8.4]} onTreeCreated={onTreeCreated} />);

    await userEvent.click(await screen.findByRole('button', { name: /baum per foto und diktat erfassen/i }));
    await userEvent.upload(
      screen.getByTestId('ai-photo-input'),
      new File([new Uint8Array([1])], 'baum.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(await screen.findByLabelText(/fotos beim anlegen als baumfotos speichern/i));
    await userEvent.click(screen.getByRole('button', { name: /^auswerten$/i }));
    await userEvent.click(await screen.findByRole('button', { name: /in formular übernehmen/i }));
    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    await userEvent.click(screen.getByRole('button', { name: /^weiter$/i }));
    const submitButton = await screen.findByRole('button', { name: /^baum anlegen$/i });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await userEvent.click(submitButton);

    await waitFor(() => expect(onTreeCreated).toHaveBeenCalled());
    expect(callsTo('/api/Images/CreateImage')).toHaveLength(0);
  });
});
