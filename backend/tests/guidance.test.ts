/**
 * Pure-function tests for pre-arrival first aid and for what a family
 * tracking link may reveal. No database, no network.
 */

import { describe, expect, it } from 'vitest';
import {
  EMERGENCY_TYPES,
  cprPatientSize,
  firstAidGuides,
  type EmergencyRequestDto,
} from '@sas/shared';
import {
  SHARE_LINK_GRACE_MS,
  SHARE_TOKEN_PATTERN,
  generateShareToken,
  shareLinkState,
  toPublicTracking,
} from '../src/services/share.service.js';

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

function caseDto(overrides: Partial<EmergencyRequestDto> = {}): EmergencyRequestDto {
  const at = new Date('2026-12-10T10:00:00Z').toISOString();
  return {
    id: 'case-1',
    code: 'SAS-ABCDE',
    status: 'EN_ROUTE_TO_SCENE',
    priority: 'P1',
    emergencyType: 'CARDIAC',
    triageReasons: ['Reported as cardiac'],
    vitals: { breathing: true },
    pickup: { lat: 17.385, lng: 78.4867 },
    notes: 'Third floor, flat 3B',
    contactPhone: '+919811111111',
    patient: {
      id: 'patient-1',
      name: 'Asha Rao',
      phone: '+919800000001',
      bloodGroup: 'B+',
      medicalNotes: 'Type 2 diabetes',
    },
    ambulance: {
      id: 'amb-1',
      vehicleNumber: 'TS09AB1234',
      type: 'ALS',
      status: 'DISPATCHED',
      location: { lat: 17.39, lng: 78.49 },
      heading: 90,
      speedMps: 12,
      crew: [{ name: 'Ravi Kumar', role: 'Paramedic' }],
      equipment: ['Defibrillator'],
      driver: { id: 'driver-1', name: 'Ravi Kumar', phone: '+919822222222' },
      lastSeenAt: at,
    },
    hospital: {
      id: 'hosp-1',
      name: 'City Hospital',
      address: 'Road 1',
      phone: '+914000000000',
      location: { lat: 17.4, lng: 78.5 },
      traumaLevel: 1,
      specialties: ['Cardiology'],
      beds: { total: 100, available: 20 },
    },
    route: null,
    etaSeconds: 240,
    etaUpdatedAt: at,
    timeline: [
      { status: 'PENDING', at, note: 'Emergency request received' },
      { status: 'ASSIGNED', at, by: 'Ravi Kumar' },
      { status: 'EN_ROUTE_TO_SCENE', at },
    ],
    responseSeconds: null,
    rating: null,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

describe('family tracking links', () => {
  it('issues tokens that match the accepted shape and do not repeat', () => {
    const tokens = new Set(Array.from({ length: 200 }, generateShareToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(token).toMatch(SHARE_TOKEN_PATTERN);
  });

  it('shows the journey of an open case', () => {
    const view = toPublicTracking(caseDto());
    expect(view.live).toBe(true);
    expect(view.ambulance?.vehicleNumber).toBe('TS09AB1234');
    expect(view.ambulance?.location).toEqual({ lat: 17.39, lng: 78.49 });
    expect(view.etaSeconds).toBe(240);
    expect(view.hospital?.name).toBe('City Hospital');
  });

  it('never reveals anything personal or clinical', () => {
    const serialised = JSON.stringify(toPublicTracking(caseDto()));
    for (const secret of [
      'Asha Rao',
      '+919800000001',
      '+919811111111',
      '+919822222222',
      'Ravi Kumar',
      'B+',
      'diabetes',
      'flat 3B',
      'Reported as cardiac',
      'breathing',
      'patient-1',
    ]) {
      expect(serialised).not.toContain(secret);
    }
  });

  it('stops sharing positions once the case closes', () => {
    const closedAt = new Date('2026-12-10T10:30:00Z');
    const closed = caseDto({
      status: 'COMPLETED',
      timeline: [{ status: 'COMPLETED', at: closedAt.toISOString() }],
    });
    const view = toPublicTracking(closed, closedAt.getTime() + 60_000);
    expect(view.live).toBe(false);
    expect(view.ambulance).toBeNull();
    expect(view.pickup).toBeNull();
    expect(view.route).toBeNull();
    expect(view.etaSeconds).toBeNull();
  });

  it('expires a while after the case closes', () => {
    const closedAt = new Date('2026-12-10T10:30:00Z');
    const closed = caseDto({
      status: 'CANCELLED',
      timeline: [{ status: 'CANCELLED', at: closedAt.toISOString() }],
    });
    expect(shareLinkState(closed, closedAt.getTime() + SHARE_LINK_GRACE_MS - 1000)).toBe('closed');
    expect(shareLinkState(closed, closedAt.getTime() + SHARE_LINK_GRACE_MS + 1000)).toBe('expired');
    expect(shareLinkState(caseDto(), Date.now() + 10 * SHARE_LINK_GRACE_MS)).toBe('live');
  });
});
