/**
 * Pre-arrival guidance for whoever is with the patient.
 *
 * The guide is chosen by the same facts triage saw (see `firstAid.ts` in the
 * shared package), so a caller who reported "not breathing" opens straight onto
 * CPR, with a metronome to keep the pace. Everything here works without the
 * server: if the connection drops mid-case, the instructions stay on screen.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  HeartPulse,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CPR_COMPRESSIONS_PER_MINUTE,
  CPR_SWAP_INTERVAL_SECONDS,
  PREPARE_FOR_CREW,
  cprGuideFor,
  firstAidGuides,
  type EmergencyType,
  type FirstAidGuide,
  type ReportedVitals,
} from '@sas/shared';
import { Card, SectionTitle } from './ui';

export function FirstAidPanel({
  emergencyType,
  vitals,
}: {
  emergencyType: EmergencyType;
  vitals: ReportedVitals | undefined;
}) {
  /**
   * Set when the caller says the patient has stopped breathing since the SOS.
   * Local on purpose: it changes what this screen tells them to do, and must
   * work even if the server cannot be reached at that moment.
   */
  const [arrested, setArrested] = useState(false);

  const guides = useMemo<FirstAidGuide[]>(() => {
    if (arrested) return [cprGuideFor(vitals?.patientAgeYears)];
    return firstAidGuides(emergencyType, vitals ?? {});
  }, [arrested, emergencyType, vitals]);

  const mostUrgent = guides[0]?.id ?? null;
  const [open, setOpen] = useState<string | null>(mostUrgent);
  // Whenever the most urgent guide changes, it is the one opened. Keyed on the
  // id, not the list: every live update re-renders with a fresh case object,
  // and that must not collapse a card the reader has just opened.
  useEffect(() => setOpen(mostUrgent), [mostUrgent]);

  const cprNeeded = guides.some((guide) => guide.offersCprCoach);

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-700 px-5 py-3.5">
        <SectionTitle>While you wait</SectionTitle>
        <p className="-mt-1 text-sm text-ink-400">
          What to do until the crew arrives. Follow the first card before anything else.
        </p>
      </div>

      {cprNeeded && <CprCoach />}

      <div className="divide-y divide-ink-700">
        {guides.map((guide, index) => (
          <GuideSection
            key={guide.id}
            guide={guide}
            urgent={index === 0}
            expanded={open === guide.id}
            onToggle={() => setOpen((current) => (current === guide.id ? null : guide.id))}
          />
        ))}
        <PrepareChecklist />
      </div>

      {!cprNeeded && (
        <div className="border-t border-ink-700 px-5 py-4">
          <button
            type="button"
            onClick={() => setArrested(true)}
            className="btn-secondary w-full py-2.5 text-emergency-300"
          >
            <HeartPulse className="h-4 w-4" aria-hidden />
            They have stopped breathing
          </button>
        </div>
      )}
    </Card>
  );
}

function GuideSection({
  guide,
  urgent,
  expanded,
  onToggle,
}: {
  guide: FirstAidGuide;
  urgent: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <section>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-start gap-3 px-5 py-4 text-left"
      >
        <span
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            urgent ? 'bg-emergency-500/20 text-emergency-300' : 'bg-ink-700 text-ink-300'
          }`}
        >
          {urgent ? (
            <AlertTriangle className="h-4 w-4" aria-hidden />
          ) : (
            <HeartPulse className="h-4 w-4" aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block font-bold ${urgent ? 'text-emergency-200' : ''}`}>
            {guide.title}
          </span>
          <span className="mt-0.5 block text-sm text-ink-300">{guide.summary}</span>
        </span>
        <ChevronDown
          className={`mt-1 h-4 w-4 shrink-0 text-ink-400 transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
          aria-hidden
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <ol className="space-y-2 px-5 pb-3 text-sm">
              {guide.steps.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="numeric flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-700 text-[11px] font-bold text-ink-200">
                    {index + 1}
                  </span>
                  <span className="text-ink-100">{step}</span>
                </li>
              ))}
            </ol>
            {guide.avoid.length > 0 && (
              <ul className="mx-5 mb-4 space-y-1 rounded-lg bg-emergency-500/10 px-3 py-2.5 text-sm text-emergency-200">
                {guide.avoid.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** A tick-off list, because in a crisis "did I unlock the door?" is a real question. */
function PrepareChecklist() {
  const [done, setDone] = useState<Set<number>>(new Set());

  return (
    <section className="px-5 py-4">
      <p className="mb-2 text-sm font-bold">Help the crew find you</p>
      <ul className="space-y-1.5">
        {PREPARE_FOR_CREW.map((item, index) => {
          const checked = done.has(index);
          return (
            <li key={item}>
              <button
                type="button"
                onClick={() =>
                  setDone((current) => {
                    const next = new Set(current);
                    if (next.has(index)) next.delete(index);
                    else next.add(index);
                    return next;
                  })
                }
                aria-pressed={checked}
                className="flex w-full items-start gap-2.5 text-left text-sm"
              >
                <CheckCircle2
                  className={`mt-0.5 h-4 w-4 shrink-0 ${checked ? 'text-teal-300' : 'text-ink-600'}`}
                  aria-hidden
                />
                <span className={checked ? 'text-ink-500 line-through' : 'text-ink-100'}>
                  {item}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const BEAT_MS = 60_000 / CPR_COMPRESSIONS_PER_MINUTE;

/**
 * A compression metronome.
 *
 * Untrained rescuers almost always push too slowly, and pace is the one thing
 * a screen can fix. The beat is audible as well as visible, because whoever is
 * doing compressions is looking at the patient, not the phone. While it runs
 * the screen is kept awake, so it does not lock in the middle of a cycle.
 */
function CprCoach() {
  const [running, setRunning] = useState(false);
  const [sound, setSound] = useState(true);
  const [compressions, setCompressions] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const click = useCallback(() => {
    if (!soundRef.current) return;
    const context = audio.current;
    if (!context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 1000;
    gain.gain.setValueAtTime(0.25, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.05);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.06);
  }, []);

  const start = (): void => {
    // Browsers only allow audio to start from a user gesture, so the context
    // is created here, in the click handler, rather than on mount.
    if (!audio.current) {
      const Context =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context) audio.current = new Context();
    }
    void audio.current?.resume();
    setStartedAt((current) => current ?? Date.now());
    setRunning(true);
  };

  // The beat. Scheduled against the clock rather than chaining intervals, so
  // it does not drift slower over a long resuscitation.
  useEffect(() => {
    if (!running) return;
    const origin = performance.now();
    let beat = 0;
    let timer = 0;
    const tick = (): void => {
      beat += 1;
      setCompressions((count) => count + 1);
      click();
      timer = window.setTimeout(tick, Math.max(0, origin + beat * BEAT_MS - performance.now()));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [running, click]);

  // The elapsed clock and the swap reminder.
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);

  // Keep the screen on while compressions are being counted.
  useEffect(() => {
    if (!running) return;
    type WakeLock = { release: () => Promise<void> };
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLock> };
    };
    let lock: WakeLock | null = null;
    nav.wakeLock
      ?.request('screen')
      .then((acquired) => {
        lock = acquired;
      })
      .catch(() => undefined);
    return () => {
      void lock?.release().catch(() => undefined);
    };
  }, [running]);

  useEffect(() => () => void audio.current?.close().catch(() => undefined), []);

  const elapsedSeconds = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const intoCycle = elapsedSeconds % CPR_SWAP_INTERVAL_SECONDS;
  const swapDue = running && elapsedSeconds >= CPR_SWAP_INTERVAL_SECONDS && intoCycle < 10;
  const clock = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="border-b border-ink-700 bg-emergency-500/5 px-5 py-5">
      <div className="flex items-center gap-5">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
          {running && (
            <motion.span
              key={compressions}
              initial={{ scale: 1, opacity: 0.6 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: BEAT_MS / 1000, ease: 'easeOut' }}
              className="absolute inset-0 rounded-full bg-emergency-500"
              aria-hidden
            />
          )}
          <motion.span
            key={`core-${compressions}`}
            initial={{ scale: running ? 0.85 : 1 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.18 }}
            className="relative flex h-20 w-20 items-center justify-center rounded-full bg-emergency-500 shadow-lg shadow-emergency-500/30"
          >
            <span className="numeric text-2xl font-extrabold text-white">
              {running ? ((compressions - 1) % 30) + 1 : CPR_COMPRESSIONS_PER_MINUTE}
            </span>
          </motion.span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-emergency-300">
            CPR coach · {CPR_COMPRESSIONS_PER_MINUTE} per minute
          </p>
          <p className="mt-1 text-sm text-ink-200">
            {running
              ? 'Push down on every beat. Hard and fast.'
              : 'Press start, then push on every beat.'}
          </p>
          <p className="numeric mt-1 text-xs text-ink-400" aria-live="off">
            {startedAt ? `${clock} elapsed · ${compressions} compressions` : 'Not started'}
          </p>
        </div>
      </div>

      <AnimatePresence>
        {swapDue && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-200"
          >
            Two minutes. If someone else is there, swap now without stopping.
          </motion.p>
        )}
      </AnimatePresence>

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={running ? () => setRunning(false) : start}
          className={`${running ? 'btn-secondary' : 'btn-primary'} flex-1 py-2.5`}
        >
          {running ? (
            <Pause className="h-4 w-4" aria-hidden />
          ) : (
            <Play className="h-4 w-4" aria-hidden />
          )}
          {running ? 'Pause' : startedAt ? 'Resume' : 'Start compressions'}
        </button>
        <button
          type="button"
          onClick={() => setSound((current) => !current)}
          className="btn-secondary px-3 py-2.5"
          aria-label={sound ? 'Mute the beat' : 'Play the beat aloud'}
          aria-pressed={sound}
        >
          {sound ? (
            <Volume2 className="h-4 w-4" aria-hidden />
          ) : (
            <VolumeX className="h-4 w-4" aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}
