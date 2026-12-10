/**
 * Pure-function tests for pre-arrival first aid. No database, no network.
 */

import { describe, expect, it } from 'vitest';
import { EMERGENCY_TYPES, cprPatientSize, firstAidGuides } from '@sas/shared';

describe('first aid guidance', () => {
  it('has a guide for every emergency type', () => {
    for (const type of EMERGENCY_TYPES) {
      const guides = firstAidGuides(type);
      expect(guides.length).toBeGreaterThan(0);
      expect(guides[0]?.steps.length).toBeGreaterThan(0);
    }
  });

  it('puts CPR first, and alone, when the patient is not breathing', () => {
    const guides = firstAidGuides('RESPIRATORY', { breathing: false });
    expect(guides.map((guide) => guide.id)).toEqual(['CPR']);
    expect(guides[0]?.offersCprCoach).toBe(true);
  });

  it('keeps bleeding control alongside CPR', () => {
    const guides = firstAidGuides('TRAUMA', { breathing: false, bleedingSeverely: true });
    expect(guides.map((guide) => guide.id)).toEqual(['CPR', 'SEVERE_BLEEDING']);
  });

  it('puts an unconscious but breathing patient in the recovery position first', () => {
    const guides = firstAidGuides('POISONING', { conscious: false, breathing: true });
    expect(guides.map((guide) => guide.id)).toEqual(['RECOVERY_POSITION', 'POISONING']);
  });

  it('only offers the metronome when CPR is needed', () => {
    expect(firstAidGuides('CARDIAC').some((guide) => guide.offersCprCoach)).toBe(false);
  });

  it('adapts the CPR technique to the patient’s size', () => {
    expect(cprPatientSize(undefined)).toBe('adult');
    expect(cprPatientSize(0)).toBe('infant');
    expect(cprPatientSize(6)).toBe('child');
    expect(cprPatientSize(40)).toBe('adult');

    const infant = firstAidGuides('PAEDIATRIC', { breathing: false, patientAgeYears: 0 })[0];
    expect(infant?.steps.join(' ')).toMatch(/two fingertips/i);
  });
});
