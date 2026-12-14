import { describe, expect, it } from 'vitest';
import { buildAIAssessment, classifyIncident, detectDuplicate } from '../src/services/ai.js';

describe('AI incident triage', () => {
  it('classifies a fire emergency accurately', () => {
    const result = classifyIncident('Warehouse fire with heavy smoke and multiple staff trapped inside');
    expect(result.type).toBe('FIRE');
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it('returns a structured assessment with clear severity and resource recommendations', () => {
    const result = buildAIAssessment({
      type: 'MEDICAL',
      description: 'Patient has chest pain and shortness of breath after severe dizziness.',
      locationName: 'North District Clinic',
      peopleAffected: 1,
      injuries: 1,
      hazards: 'cardiac emergency',
    });

    expect(result.severity.severity).toBe('HIGH');
    expect(result.resources.resources.length).toBeGreaterThan(0);
    expect(result.summary.summary).toContain('North District Clinic');
    expect(result.summary.decisionSupport).toMatch(/human dispatcher/i);
  });

  it('flags nearby similar reports as possible duplicates', () => {
    const result = detectDuplicate(
      'Three vehicles collided on Rivergate Expressway with multiple injuries',
      [
        {
          id: 'inc-1',
          description: 'Three vehicles collided on Rivergate Expressway with entrapment and multiple injuries',
          latitude: 40.7128,
          longitude: -74.006,
        },
      ],
      { latitude: 40.7129, longitude: -74.0061 },
    );
    expect(result.duplicate).toBe(true);
    expect(result.incidentId).toBe('inc-1');
  });
});
