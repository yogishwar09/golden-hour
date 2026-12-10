/**
 * The family tracking page, opened from a link the patient shared.
 *
 * No account, no sign-in: the token in the URL is the credential. The page
 * polls rather than opening a socket, because sockets here are authenticated
 * per user and a relative is not one. Every few seconds is plenty for
 * watching an ambulance approach, and the countdown fills the gaps.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { Ambulance as AmbulanceIcon, Building2, Link2Off, Navigation, Phone } from 'lucide-react';
import {
  AMBULANCE_TYPE_LABELS,
  REQUEST_STATUS_LABELS,
  type AmbulanceDto,
  type LatLng,
  type PublicTrackingDto,
  type TimelineEventDto,
} from '@sas/shared';
import { api, errorMessage } from '../lib/api';
import { useCountdown } from '../hooks/useCountdown';
import { MapView } from '../components/MapView';
import { StatusTimeline } from '../components/StatusTimeline';
import { Card, ErrorNotice, FullPageLoader, SectionTitle } from '../components/ui';
import { formatDistance, formatEta, REQUEST_STATUS_STYLES } from '../lib/format';

const POLL_MS = 4000;

export function TrackShared() {
  const { token = '' } = useParams();
  const [data, setData] = useState<PublicTrackingDto | null>(null);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;

    const load = async (): Promise<void> => {
      try {
        const response = await api.get<PublicTrackingDto>(`/track/${encodeURIComponent(token)}`);
        if (cancelled) return;
        setData(response.data);
        setError(null);
        // A closed case will not change again; stop asking.
        if (!response.data.live) return;
      } catch (caught) {
        if (cancelled) return;
        if (axios.isAxiosError(caught) && caught.response?.status === 404) {
          setExpired(true);
          return;
        }
        // A dropped connection is shown but polling carries on.
        setError(errorMessage(caught));
      }
      timer = window.setTimeout(() => void load(), POLL_MS);
    };

    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token]);

  if (expired) return <ExpiredLink />;
  if (!data) {
    return error ? (
      <div className="mx-auto max-w-md p-6">
        <ErrorNotice message={error} />
      </div>
    ) : (
      <FullPageLoader label="Finding the ambulance" />
    );
  }
  return <SharedView data={data} error={error} />;
}

function SharedView({ data, error }: { data: PublicTrackingDto; error: string | null }) {
  const travelling = ['ASSIGNED', 'EN_ROUTE_TO_SCENE', 'TRANSPORTING'].includes(data.status);
  const liveEta = useCountdown(data.etaSeconds, data.live && travelling);

  /** MapView draws full vehicle DTOs; the public view fills in the rest. */
  const ambulances = useMemo<AmbulanceDto[]>(() => {
    if (!data.ambulance) return [];
    return [
      {
        id: data.ambulance.vehicleNumber,
        ...data.ambulance,
        crew: [],
        equipment: [],
        lastSeenAt: data.updatedAt,
      },
    ];
  }, [data.ambulance, data.updatedAt]);

  const fitPoints = useMemo(() => {
    const points: LatLng[] = [];
    if (data.pickup) points.push(data.pickup);
    if (data.ambulance?.location) points.push(data.ambulance.location);
    if (data.status === 'TRANSPORTING' && data.hospital) points.push(data.hospital.location);
    return points;
  }, [data.pickup, data.ambulance?.location, data.hospital, data.status]);

  const events: TimelineEventDto[] = data.timeline;

  return (
    // On a phone the map belongs straight under the ETA -- it is what a worried
    // relative opened the link to see -- so the column's children join one
    // flex column there and are reordered. From `lg` it is two columns.
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 p-4 sm:p-6 lg:grid lg:grid-cols-[minmax(0,380px)_1fr] lg:items-start">
      <div className="contents lg:block lg:space-y-5">
        <header className="flex items-center gap-2 pt-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emergency-500">
            <AmbulanceIcon className="h-4 w-4 text-white" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-extrabold">
              Smart<span className="text-emergency-400">Ambulance</span>
            </p>
            <p className="text-xs text-ink-400">Shared live tracking · {data.code}</p>
          </div>
        </header>

        {error && <ErrorNotice message={`Live updates paused: ${error}`} />}

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-ink-700 px-5 py-3.5">
            <span className="text-sm font-semibold text-ink-300">Status</span>
            <span className={`chip ${REQUEST_STATUS_STYLES[data.status]}`}>
              {REQUEST_STATUS_LABELS[data.status]}
            </span>
          </div>

          <div className="px-5 py-6 text-center">
            {travelling && data.live ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wider text-ink-400">
                  {data.status === 'TRANSPORTING' ? 'Reaching hospital in' : 'Reaching them in'}
                </p>
                <p className="numeric mt-1 text-5xl font-extrabold leading-none text-emergency-300">
                  {formatEta(liveEta)}
                </p>
                {data.route && (
                  <p className="mt-2 text-sm text-ink-400">
                    {formatDistance(data.route.distanceMetres)}{' '}
                    {data.status === 'TRANSPORTING' ? 'to go' : 'away'}
                  </p>
                )}
              </>
            ) : (
              <p className="text-2xl font-bold leading-tight text-emergency-300">
                {REQUEST_STATUS_LABELS[data.status]}
              </p>
            )}
            {!data.live && (
              <p className="mt-2 text-sm text-ink-400">
                This case has closed, so the ambulance's position is no longer shared.
              </p>
            )}
          </div>

          {data.ambulance && (
            <div className="flex items-center gap-3 border-t border-ink-700 px-5 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15">
                <AmbulanceIcon className="h-5 w-5 text-sky-300" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="numeric text-sm font-bold">{data.ambulance.vehicleNumber}</p>
                <p className="text-xs text-ink-400">{AMBULANCE_TYPE_LABELS[data.ambulance.type]}</p>
              </div>
            </div>
          )}

          {data.hospital && (
            <div className="flex items-center gap-3 border-t border-ink-700 px-5 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-500/15">
                <Building2 className="h-5 w-5 text-teal-300" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-400">Going to</p>
                <p className="truncate text-sm font-bold">{data.hospital.name}</p>
                <p className="truncate text-xs text-ink-400">{data.hospital.address}</p>
              </div>
              {data.hospital.phone && (
                <a
                  href={`tel:${data.hospital.phone}`}
                  className="btn-secondary px-3 py-2"
                  aria-label={`Call ${data.hospital.name}`}
                >
                  <Phone className="h-4 w-4" aria-hidden />
                </a>
              )}
            </div>
          )}
        </Card>

        <Card className="order-2 p-5 lg:order-none">
          <SectionTitle>Progress</SectionTitle>
          <StatusTimeline status={data.status} events={events} />
        </Card>

        <p className="order-2 px-1 text-xs text-ink-500 lg:order-none">
          Shared by the person who called the ambulance. This page shows the journey only; no
          medical or personal details are included.
        </p>
      </div>

      <Card className="relative order-1 h-[360px] overflow-hidden p-0 lg:sticky lg:top-6 lg:order-none lg:h-[calc(100vh-3rem)]">
        <MapView
          className="h-full w-full"
          {...(data.pickup ? { centre: data.pickup } : {})}
          patient={data.pickup}
          ambulances={ambulances}
          hospitals={
            data.hospital
              ? [
                  {
                    id: 'destination',
                    ...data.hospital,
                    traumaLevel: 0,
                    specialties: [],
                    beds: { total: 0, available: 0 },
                  },
                ]
              : []
          }
          destinationHospitalId={data.hospital ? 'destination' : null}
          route={data.route}
          routeStage={data.status === 'TRANSPORTING' ? 'toHospital' : 'toScene'}
          fitTo={fitPoints}
          focusedAmbulanceId={data.ambulance?.vehicleNumber ?? null}
        />
        {data.ambulance?.location && data.live && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 z-[1000] -translate-x-1/2">
            <div className="flex items-center gap-2 rounded-full border border-ink-700 bg-ink-900/90 px-4 py-2 text-sm shadow-xl backdrop-blur">
              <Navigation className="h-4 w-4 text-sky-300" aria-hidden />
              <span className="numeric font-semibold">{data.ambulance.vehicleNumber}</span>
              <span className="whitespace-nowrap text-ink-400">
                {Math.round(data.ambulance.speedMps * 3.6)} km/h
              </span>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function ExpiredLink() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <Link2Off className="h-10 w-10 text-ink-500" aria-hidden />
      <div>
        <p className="text-xl font-bold text-ink-200">This tracking link has ended</p>
        <p className="mt-1 max-w-sm text-ink-400">
          Links stop working a couple of hours after the case closes, or the address may have been
          copied incompletely.
        </p>
      </div>
      <Link to="/" className="btn-secondary">
        Go to SmartAmbulance
      </Link>
    </div>
  );
}
