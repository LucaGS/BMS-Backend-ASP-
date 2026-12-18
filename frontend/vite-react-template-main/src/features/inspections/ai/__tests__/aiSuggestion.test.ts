import { describe, expect, it } from 'vitest';
import { VITALITY_OPTIONS } from '@/entities/inspection';
import {
  createInitialCrownInspection,
  createInitialFormFields,
  createInitialStemBaseInspection,
  createInitialTrunkInspection,
} from '../../forms/inspectionFormConfig';
import { appendText, applySuggestion, matchMeasures, normalizeResponse } from '../aiSuggestion';

const response = normalizeResponse({
  model: 'gemini-flash-latest',
  hints: ['Krone nur teilweise sichtbar.', 42],
  suggestion: {
    isSafeForTraffic: null,
    developmentalStage: 'Reifungsphase',
    vitality: VITALITY_OPTIONS[1],
    description: 'Totholz in der Krone, Fruchtkörper am Stammfuß.',
    newInspectionIntervall: null,
    measureDeadline: 'Innerhalb von 4 Wochen',
    suggestedMeasures: ['Totholzentfernung', 'Eingehende Untersuchung'],
    crownInspection: {
      notes: '',
      findings: [{ key: 'deadwood', label: 'Totholz', description: 'bis 5 cm', source: 'sprache' }],
    },
    trunkInspection: { notes: 'Rinde leicht beschädigt', findings: [{ key: 'gibtEsNicht', label: 'x', description: '', source: 'foto' }] },
    stemBaseInspection: {
      notes: '',
      findings: [{ key: 'fungalFruitingBody', label: 'Fruchtkörper', description: 'Brandkrustenpilz', source: 'beides' }],
    },
  },
});

describe('aiSuggestion', () => {
  it('normalizes the response defensively', () => {
    expect(response.hints).toEqual(['Krone nur teilweise sichtbar.']);
    expect(normalizeResponse(null).suggestion.crownInspection.findings).toEqual([]);
    expect(normalizeResponse({ suggestion: { isSafeForTraffic: 'ja' } }).suggestion.isSafeForTraffic).toBeNull();
  });

  it('adds findings and texts without removing what is already there', () => {
    const form = { ...createInitialFormFields(), description: 'Baum steht an Straße.' };
    const crown = { ...createInitialCrownInspection(), dryBranches: true, deadwoodDescription: 'Südseite' };

    const next = applySuggestion(
      form,
      { crown, trunk: createInitialTrunkInspection(), stemBase: createInitialStemBaseInspection() },
      response.suggestion,
    );

    expect(next.sections.crown.dryBranches).toBe(true);
    expect(next.sections.crown.deadwood).toBe(true);
    expect(next.sections.crown.deadwoodDescription).toBe('Südseite; bis 5 cm');
    expect(next.sections.stemBase.fungalFruitingBody).toBe(true);
    expect(next.sections.stemBase.fungalFruitingBodyDescription).toBe('Brandkrustenpilz');
    expect(next.sections.trunk.notes).toBe('Rinde leicht beschädigt');
    expect(next.sections.trunk).not.toHaveProperty('gibtEsNicht');
    expect(next.form.description).toBe('Baum steht an Straße. Totholz in der Krone, Fruchtkörper am Stammfuß.');
    expect(next.form.vitality).toBe(VITALITY_OPTIONS[1]);
    expect(next.form.developmentalStage).toBe('Reifungsphase');
    expect(next.form.measureDeadline).toBe('Innerhalb von 4 Wochen');
    // Nicht beurteilt: bleibt, wie es war.
    expect(next.form.isSafeForTraffic).toBeNull();
    expect(next.form.newInspectionIntervall).toBe(form.newInspectionIntervall);
  });

  it('does not duplicate text when applied twice', () => {
    expect(appendText('Totholz bis 5 cm', 'bis 5 cm')).toBe('Totholz bis 5 cm');
    expect(appendText('', ' neu ')).toBe('neu');
  });

  it('matches suggested measures to the catalog by name', () => {
    const result = matchMeasures(
      ['Totholzentfernung', 'Eingehende Untersuchung', 'Seilsicherung'],
      [
        { id: 1, measureName: 'totholzentfernung' },
        { id: 2, measureName: 'Kronenpflege' },
      ],
    );
    expect(result).toEqual({ matchedIds: [1], missing: ['Eingehende Untersuchung', 'Seilsicherung'] });
  });
});
