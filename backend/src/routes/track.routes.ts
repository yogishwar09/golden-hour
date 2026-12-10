import { Router } from 'express';
import { publicTracking } from '../controllers/emergency.controller.js';

/**
 * Family tracking links. The only case data reachable without signing in, so
 * the token is the credential and the response is a deliberately thin view;
 * see `share.service.ts`.
 */
export const trackRoutes = Router();

trackRoutes.get('/:token', publicTracking);
