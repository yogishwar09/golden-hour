/**
 * Family tracking links through the real API: who can create one, what a link
 * holder sees without signing in, and when the link stops working.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { EmergencyRequest } from '../src/models/index.js';
import {
  CENTRE,
  createAmbulance,
  createHospital,
  createUser,
  login,
  offset,
  resetTestData,
  startTestDatabase,
  stopTestDatabase,
  testApp,
} from './helpers.js';

let app: Express;

beforeAll(async () => {
  await startTestDatabase();
  app = testApp();
});

afterAll(stopTestDatabase);
beforeEach(resetTestData);

/** A patient with an open case, and a crewed vehicle nearby so it stays open. */
async function openCase() {
  const hospital = await createHospital(offset(CENTRE, 1200, 800));
  const driver = await createUser({ email: 'crew@example.com', role: 'driver', name: 'Crew One' });
  await createAmbulance({
    vehicleNumber: 'TS09SH0001',
    driver,
    hospital,
    at: offset(CENTRE, 500, 0),
  });
  await createUser({ email: 'caller@example.com', name: 'Asha Rao', phone: '+919800000001' });
  const token = await login(app, 'caller@example.com');

  const response = await request(app)
    .post('/api/emergency')
    .set('Authorization', `Bearer ${token}`)
    .send({
      emergencyType: 'CARDIAC',
      pickup: CENTRE,
      notes: 'Third floor, flat 3B',
      vitals: { breathing: true, conscious: true },
    })
    .expect(201);

  return { token, caseId: response.body.request.id as string };
}

async function shareLink(token: string, caseId: string, expected = 200): Promise<string> {
  const response = await request(app)
    .post(`/api/emergency/${caseId}/share`)
    .set('Authorization', `Bearer ${token}`)
    .expect(expected);
  return response.body.token as string;
}

describe('family tracking links', () => {
  it('stores what the caller reported, for the pre-arrival guidance', async () => {
    const { token, caseId } = await openCase();
    const response = await request(app)
      .get(`/api/emergency/${caseId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.body.request.vitals).toEqual({ breathing: true, conscious: true });
  });

  it('lets anyone holding the link follow the case without signing in', async () => {
    const { token, caseId } = await openCase();
    const link = await shareLink(token, caseId);

    const response = await request(app).get(`/api/track/${link}`).expect(200);
    expect(response.body.live).toBe(true);
    expect(response.body.code).toMatch(/^SAS-/);
    expect(response.headers['cache-control']).toBe('no-store');

    const body = JSON.stringify(response.body);
    expect(body).not.toContain('Asha Rao');
    expect(body).not.toContain('+919800000001');
    expect(body).not.toContain('flat 3B');
  });

  it('hands out the same link every time for one case', async () => {
    const { token, caseId } = await openCase();
    expect(await shareLink(token, caseId)).toBe(await shareLink(token, caseId));
  });

  it('never includes the token in an ordinary case response', async () => {
    const { token, caseId } = await openCase();
    const link = await shareLink(token, caseId);
    const response = await request(app)
      .get(`/api/emergency/${caseId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(JSON.stringify(response.body)).not.toContain(link);
  });

  it('will not create a link for someone else’s case', async () => {
    const { caseId } = await openCase();
    await createUser({ email: 'other@example.com' });
    const otherToken = await login(app, 'other@example.com');
    await shareLink(otherToken, caseId, 404);
  });

  it('rejects unknown and malformed tokens alike', async () => {
    await request(app).get('/api/track/not-a-token').expect(404);
    await request(app)
      .get(`/api/track/${'A'.repeat(24)}`)
      .expect(404);
  });

  it('stops sharing positions once the case is cancelled, then expires', async () => {
    const { token, caseId } = await openCase();
    const link = await shareLink(token, caseId);

    await request(app)
      .post(`/api/emergency/${caseId}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'No longer needed' })
      .expect(200);

    const closed = await request(app).get(`/api/track/${link}`).expect(200);
    expect(closed.body.live).toBe(false);
    expect(closed.body.ambulance).toBeNull();
    expect(closed.body.pickup).toBeNull();

    // No new links for a closed case.
    await shareLink(token, caseId, 409);

    // Age the closure past the grace period.
    const longAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await EmergencyRequest.updateOne(
      { _id: caseId },
      { $set: { 'timeline.$[].at': longAgo, updatedAt: longAgo } },
      { timestamps: false },
    );
    await request(app).get(`/api/track/${link}`).expect(404);
  });
});
