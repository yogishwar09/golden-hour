/**
 * "Share live tracking" on the patient's screen.
 *
 * Uses the phone's own share sheet where there is one (WhatsApp, SMS, ...),
 * because that is where a relative will be reached, and falls back to copying
 * the link. The link itself is created on the first press and reused after.
 */

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Share2 } from 'lucide-react';
import type { ShareLinkDto } from '@sas/shared';
import { api, errorMessage } from '../lib/api';
import { Spinner } from './ui';

export function trackingUrl(token: string): string {
  return `${window.location.origin}/track/${token}`;
}

export function ShareTrackingButton({ requestId, code }: { requestId: string; code: string }) {
  const [busy, setBusy] = useState(false);

  const share = async (): Promise<void> => {
    setBusy(true);
    try {
      const { data } = await api.post<ShareLinkDto>(`/emergency/${requestId}/share`);
      const url = trackingUrl(data.token);
      const text = `I've called an ambulance (case ${code}). You can follow it live here:`;

      if (navigator.share) {
        try {
          await navigator.share({ title: 'Ambulance on the way', text, url });
          return;
        } catch (error) {
          // Closing the share sheet is a choice, not a failure.
          if ((error as Error).name === 'AbortError') return;
        }
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success('Tracking link copied. Paste it to family or friends.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void share()}
      disabled={busy}
      className="btn-secondary w-full py-2.5"
    >
      {busy ? <Spinner className="h-4 w-4" /> : <Share2 className="h-4 w-4" aria-hidden />}
      Share live tracking with family
    </button>
  );
}
