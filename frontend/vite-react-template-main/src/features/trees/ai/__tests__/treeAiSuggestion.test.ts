import { describe, expect, it } from 'vitest';
import { applyTreeSuggestion, normalizeTreeResponse } from '../treeAiSuggestion';

const emptyForm = {
  number: '42',
  species: 'Linde',
  treeSizeMeters: '12',
  crownDiameterMeters: '6',
  numberOfTrunks: '3',
  trunkDiameter1: '30',
  trunkDiameter2: '20',
  trunkDiameter3: '10',
  trafficSafetyExpectation: 'Keine',
};

describe('treeAiSuggestion', () => {
  it('normalizes the response and drops invalid values', () => {
    const result = normalizeTreeResponse({
      model: 'm',
      hints: ['Höhe geschätzt', 3],
      suggestion: {
        species: ' Stieleiche (Quercus robur) ',
        speciesCertainty: 'vermutet',
        number: null,
        treeSizeMeters: 18,
        treeSizeEstimated: true,
        crownDiameterMeters: -1,
        numberOfTrunks: null,
        trunkDiametersCm: [38.2, 'x', 0],
        trafficSafetyExpectation: 'unklar',
      },
    });
    expect(result.hints).toEqual(['Höhe geschätzt']);
    expect(result.suggestion).toMatchObject({
      species: 'Stieleiche (Quercus robur)',
      number: null,
      treeSizeMeters: 18,
      treeSizeEstimated: true,
      crownDiameterMeters: null,
      trunkDiametersCm: [38.2],
      trafficSafetyExpectation: null,
    });
  });

  it('only overrides what the AI assessed and replaces all trunk diameters', () => {
    const { suggestion } = normalizeTreeResponse({
      suggestion: { species: 'Stieleiche', treeSizeMeters: 18, trunkDiametersCm: [38.2], trafficSafetyExpectation: 'Höher' },
    });
    expect(applyTreeSuggestion(emptyForm, suggestion)).toEqual({
      ...emptyForm,
      species: 'Stieleiche',
      treeSizeMeters: '18',
      numberOfTrunks: '1',
      trunkDiameter1: '38.2',
      trunkDiameter2: '',
      trunkDiameter3: '',
      trafficSafetyExpectation: 'Höher',
    });
  });
});
