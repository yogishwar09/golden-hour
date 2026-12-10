/**
 * Family tracking links.
 *
 * When someone calls an ambulance, the next thing they do is phone a relative,
 * and the relative's first question is "where is it now?". A share link lets
 * the patient answer that once: anyone holding the URL can watch the ambulance
 * approach and see which hospital it is going to, without an account.
 *
 * Because the URL is the only credential, the link is designed on the
 * assumption that it will be forwarded further than intended:
 *
 * - The token is 144 bits from a CSPRNG, so it cannot be guessed or enumerated.
 * - What it reveals is the journey, never the patient: no name, phone number,
 *   blood group, medical notes, triage reasoning or crew identities.
 * - It stops showing positions the moment the case closes, and stops answering
 *   at all a short while after, so an old link in a chat history is inert.
 */

import { randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import {
  TERMINAL_REQUEST_STATUSES,
  type EmergencyRequestDto,
  type PublicTrackingDto,
  type Role,
} from '@sas/shared';
import { EmergencyRequest } from '../models/index.js';
import { ApiError } from '../utils/errors.js';
import { sameId } from '../utils/ids.js';
import { recordAudit } from './audit.service.js';
import { REQUEST_POPULATION, serializeRequest } from './serialize.js';

/** How long a closed case's link keeps showing its final status. */
export const SHARE_LINK_GRACE_MS = 2 * 60 * 60 * 1000;

/** 18 random bytes, base64url: 24 characters, no padding. */
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{24}$/;

export function generateShareToken(): string {
  return randomBytes(18).toString('base64url');
}

export type ShareLinkState = 'live' | 'closed' | 'expired';

/** Whether a link should show the journey, only the outcome, or nothing. */
export function shareLinkState(caseDto: EmergencyRequestDto, now = Date.now()): ShareLinkState {
  if (!TERMINAL_REQUEST_STATUSES.includes(caseDto.status)) return 'live';
  const closedAt = Date.parse(caseDto.timeline.at(-1)?.at ?? caseDto.updatedAt);
  return now - closedAt > SHARE_LINK_GRACE_MS ? 'expired' : 'closed';
}

/**
 * Reduces a full case to what a link holder may see.
 *
 * Built field by field from an allow-list, like every other DTO here, so a
 * field added to the case later does not appear on a public page by default.
 */
export function toPublicTracking(
  caseDto: EmergencyRequestDto,
  now = Date.now(),
): PublicTrackingDto {
  const live = shareLinkState(caseDto, now) === 'live';
  const ambulance = caseDto.ambulance;
  const hospital = caseDto.hospital;

  return {
    code: caseDto.code,
    status: caseDto.status,
    live,
    pickup: live ? caseDto.pickup : null,
    ambulance:
      ambulance && live
        ? {
            vehicleNumber: ambulance.vehicleNumber,
            type: ambulance.type,
            status: ambulance.status,
            location: ambulance.location,
            heading: ambulance.heading,
            speedMps: ambulance.speedMps,
          }
        : null,
    hospital: hospital
      ? {
          name: hospital.name,
          address: hospital.address,
          phone: hospital.phone,
          location: hospital.location,
        }
      : null,
    route: live ? (caseDto.route ?? null) : null,
    etaSeconds: live ? (caseDto.etaSeconds ?? null) : null,
    // Statuses and times only: notes can name people ("declined by ...").
    timeline: caseDto.timeline.map((entry) => ({ status: entry.status, at: entry.at })),
    updatedAt: caseDto.updatedAt,
  };
}

/**
 * Returns the case's share token, creating it on first use.
 *
 * Idempotent, so pressing "share" twice hands out the same link rather than
 * silently invalidating the one already sent to a relative.
 */
export async function getOrCreateShareToken(options: {
  requestId: string;
  actorId: string;
  actorRole: Role;
  ip?: string | undefined;
}): Promise<string> {
  if (!Types.ObjectId.isValid(options.requestId)) throw ApiError.badRequest('Invalid request id');

  const doc = await EmergencyRequest.findById(options.requestId).select(
    'patient status shareToken code',
  );
  // The same answer whether the case is missing or someone else's, so the
  // endpoint cannot be used to probe which case ids exist.
  if (!doc || (options.actorRole !== 'admin' && !sameId(doc.patient, options.actorId))) {
    throw ApiError.notFound('Emergency request not found');
  }
  if (TERMINAL_REQUEST_STATUSES.includes(doc.status)) {
    throw ApiError.conflict('This case has closed, so there is nothing left to track');
  }
  if (doc.shareToken) return doc.shareToken;

  const token = generateShareToken();
  // Conditional, so two simultaneous presses cannot mint two different links.
  const updated = await EmergencyRequest.findOneAndUpdate(
    { _id: doc._id, shareToken: null },
    { $set: { shareToken: token } },
    { new: true, projection: { shareToken: 1 } },
  );
  const issued = updated?.shareToken ?? (await EmergencyRequest.findById(doc._id))?.shareToken;
  if (!issued) throw ApiError.internal('Could not create a tracking link');

  recordAudit({
    actorId: options.actorId,
    actorRole: options.actorRole,
    action: 'request.share_link_created',
    entityType: 'EmergencyRequest',
    entityId: doc._id.toString(),
    meta: { code: doc.code },
    ip: options.ip,
  });
  return issued;
}

/** What a link holder sees, or a 404 for an unknown or expired link. */
export async function getPublicTracking(token: string): Promise<PublicTrackingDto> {
  const notFound = ApiError.notFound('This tracking link is not valid or has expired');
  if (!SHARE_TOKEN_PATTERN.test(token)) throw notFound;

  const doc = await EmergencyRequest.findOne({ shareToken: token }).populate(
    REQUEST_POPULATION as unknown as string[],
  );
  if (!doc) throw notFound;

  const caseDto = serializeRequest(doc);
  if (shareLinkState(caseDto) === 'expired') throw notFound;
  return toPublicTracking(caseDto);
}
