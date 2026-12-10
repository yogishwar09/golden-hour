/**
 * Pre-arrival instructions: what the people beside the patient should do while
 * the ambulance is on its way.
 *
 * Real dispatch centres do not hang up after sending a vehicle. A call-taker
 * stays on the line and talks the caller through CPR, bleeding control or the
 * recovery position, because the minutes before the crew arrives are the
 * minutes that decide the outcome -- for a cardiac arrest, survival falls by
 * roughly a tenth for every minute without compressions.
 *
 * This is the same idea as a transparent rule table, like `triage.ts`. Every
 * guide is plain lay first aid, the kind taught on a one-day course, and it is
 * chosen from the same facts triage used. The most urgent guide always comes
 * first, so a panicking reader sees the one thing that matters at the top.
 */

import type { EmergencyType } from './enums.js';
import type { ReportedVitals } from './triage.js';

export type FirstAidGuideId =
  | 'CPR'
  | 'SEVERE_BLEEDING'
  | 'RECOVERY_POSITION'
  | 'CARDIAC'
  | 'STROKE'
  | 'RESPIRATORY'
  | 'TRAUMA'
  | 'BURNS'
  | 'OBSTETRIC'
  | 'POISONING'
  | 'PAEDIATRIC'
  | 'PSYCHIATRIC'
  | 'GENERAL';

export interface FirstAidGuide {
  id: FirstAidGuideId;
  title: string;
  /** One sentence a frightened reader can act on without reading further. */
  summary: string;
  steps: string[];
  /** Common, harmful instincts worth naming explicitly. */
  avoid: string[];
  /** True when the screen should offer the compression metronome. */
  offersCprCoach: boolean;
}

/** Compressions per minute, the middle of the 100-120 range resuscitation councils teach. */
export const CPR_COMPRESSIONS_PER_MINUTE = 110;

/** Rescuers tire and compressions get shallow; swapping every two minutes keeps them effective. */
export const CPR_SWAP_INTERVAL_SECONDS = 120;

/** Who is having compressions, which changes the technique. */
export type CprPatientSize = 'infant' | 'child' | 'adult';

export function cprPatientSize(ageYears: number | undefined): CprPatientSize {
  if (ageYears === undefined) return 'adult';
  if (ageYears < 1) return 'infant';
  if (ageYears < 12) return 'child';
  return 'adult';
}

function cprGuide(ageYears: number | undefined): FirstAidGuide {
  const size = cprPatientSize(ageYears);
  const technique: Record<CprPatientSize, string[]> = {
    adult: [
      'Lay them on their back on a firm surface, on the floor if you can.',
      'Kneel beside them. Put the heel of one hand in the centre of the chest, the other hand on top, fingers interlocked.',
      'Keep your arms straight, shoulders over your hands, and push down hard: about 5-6 cm.',
    ],
    child: [
      'Lay the child on their back on a firm surface.',
      'Put the heel of one hand in the centre of the chest. Use two hands if you cannot push deep enough with one.',
      'Push down about one third of the depth of the chest: roughly 5 cm.',
    ],
    infant: [
      'Lay the baby on their back on a firm, flat surface.',
      'Put two fingertips in the centre of the chest, just below the nipple line.',
      'Push down about one third of the depth of the chest: roughly 4 cm.',
    ],
  };

  return {
    id: 'CPR',
    title: size === 'adult' ? 'Start CPR now' : `Start CPR now (${size})`,
    summary:
      'Push hard and fast in the centre of the chest, and do not stop until the crew takes over.',
    steps: [
      ...technique[size],
      `Push at ${CPR_COMPRESSIONS_PER_MINUTE} a minute. Use the beat on this screen to keep pace.`,
      'Let the chest come all the way back up after each push.',
      'If someone else is there, swap every two minutes, without pausing for more than a second or two.',
      'If a public defibrillator (AED) is nearby, send someone for it. Switch it on and follow its voice.',
      'Keep going until the crew takes over, or the person starts breathing normally.',
    ],
    avoid: [
      'Do not stop to check for a pulse. Compressions are what keep blood reaching the brain.',
      'Do not worry about hurting them. Doing nothing is far more dangerous.',
    ],
    offersCprCoach: true,
  };
}

const SEVERE_BLEEDING: FirstAidGuide = {
  id: 'SEVERE_BLEEDING',
  title: 'Stop the bleeding',
  summary: 'Press hard on the wound with a cloth and keep pressing until the crew arrives.',
  steps: [
    'Put gloves or a plastic bag on your hands if you can do it quickly.',
    'Press firmly on the wound with a clean cloth, towel or clothing.',
    'If blood soaks through, put more cloth on top. Do not lift the first layer.',
    'Keep the pressure on without letting go to look.',
    'If something is stuck in the wound, leave it there and press around it.',
    'Have them lie down and keep them warm.',
  ],
  avoid: ['Do not remove an object stuck in the wound.', 'Do not keep lifting the cloth to check.'],
  offersCprCoach: false,
};

const RECOVERY_POSITION: FirstAidGuide = {
  id: 'RECOVERY_POSITION',
  title: 'Keep their airway open',
  summary: 'If they are breathing but will not wake, roll them onto their side.',
  steps: [
    'Check they are breathing: watch the chest rise and listen near the mouth for up to 10 seconds.',
    'Roll them onto their side, with the top leg bent at the knee to stop them rolling over.',
    'Tilt the head back slightly so the airway stays open and anything in the mouth can drain.',
    'Stay with them and keep checking their breathing.',
    'If they stop breathing, start CPR straight away.',
  ],
  avoid: ['Do not give them anything to eat or drink.', 'Do not leave them on their back.'],
  offersCprCoach: false,
};

const BY_EMERGENCY: Record<EmergencyType, FirstAidGuide> = {
  CARDIAC: {
    id: 'CARDIAC',
    title: 'Chest pain',
    summary: 'Keep them still and comfortable, and be ready to start CPR.',
    steps: [
      'Help them sit down, half sitting with knees bent is often easiest on the heart.',
      'Loosen anything tight around the neck, chest and waist.',
      'If they carry their own prescribed heart medicine, such as a GTN spray, help them take it.',
      'Keep them calm and still. Do not let them walk around.',
      'If they collapse and stop breathing normally, start CPR at once.',
    ],
    avoid: ['Do not let them drive or walk to meet the ambulance.'],
    offersCprCoach: false,
  },
  STROKE: {
    id: 'STROKE',
    title: 'Suspected stroke',
    summary:
      'Note the time the symptoms started. The hospital will ask, and it decides the treatment.',
    steps: [
      'Write down the time the symptoms began, or the last time they were seen well.',
      'Look for FAST: Face drooping, Arm weakness, Speech slurred.',
      'Keep them lying down with the head and shoulders slightly raised.',
      'If they become drowsy but are breathing, put them in the recovery position.',
    ],
    avoid: [
      'Do not give food, drink or medicine. Swallowing may not be safe.',
      'Do not let them sleep it off.',
    ],
    offersCprCoach: false,
  },
  RESPIRATORY: {
    id: 'RESPIRATORY',
    title: 'Difficulty breathing',
    summary: 'Sit them upright, leaning slightly forward, and help with their own inhaler.',
    steps: [
      'Sit them up, leaning slightly forward, with their arms resting on a table or their knees.',
      'If they have their own reliever inhaler, help them use it.',
      'Loosen tight clothing and get fresh air into the room.',
      'Talk calmly. Panic makes breathing harder.',
      'If they have a known severe allergy and an adrenaline pen, help them use it in the outer thigh.',
    ],
    avoid: ['Do not lay them flat.'],
    offersCprCoach: false,
  },
  TRAUMA: {
    id: 'TRAUMA',
    title: 'Injury or accident',
    summary: 'Keep them still unless they are in danger where they are.',
    steps: [
      'Make sure you are safe first: traffic, fire, electricity.',
      'Do not move them unless they are in danger. A fall or collision can injure the spine.',
      'If they must stay where they are, keep their head still, in line with their body.',
      'Press on any heavy bleeding with a cloth.',
      'Cover them to keep them warm, and keep talking to them.',
    ],
    avoid: [
      'Do not remove a motorcyclist’s helmet.',
      'Do not give food or drink; they may need surgery.',
    ],
    offersCprCoach: false,
  },
  BURNS: {
    id: 'BURNS',
    title: 'Burns',
    summary: 'Cool the burn under cool running water for a full 20 minutes.',
    steps: [
      'Stop the burning: move away from the heat source and put out flames.',
      'Cool the burn with cool or lukewarm running water for 20 minutes.',
      'Remove rings, watches and clothing near the burn, unless they are stuck to the skin.',
      'Cover loosely with cling film or a clean, non-fluffy cloth.',
      'Keep the rest of them warm. Cooling a large burn can chill the whole body.',
    ],
    avoid: [
      'Do not use ice, butter, toothpaste or oil.',
      'Do not burst blisters or peel off anything stuck to the burn.',
    ],
    offersCprCoach: false,
  },
  OBSTETRIC: {
    id: 'OBSTETRIC',
    title: 'Pregnancy or childbirth',
    summary: 'Help her lie on her left side and get clean towels ready.',
    steps: [
      'Help her lie on her left side, or in whatever position is most comfortable.',
      'Note when contractions started, how far apart they are, and whether her waters have broken.',
      'Get clean towels and a blanket ready, and warm the room.',
      'If the baby is born before the crew arrives, dry the baby, put them skin to skin on her chest, and cover them both.',
      'Leave the cord and the afterbirth alone for the crew.',
    ],
    avoid: ['Do not pull on the baby or the cord.', 'Do not let her push on a toilet.'],
    offersCprCoach: false,
  },
  POISONING: {
    id: 'POISONING',
    title: 'Poisoning or overdose',
    summary: 'Find the packet, bottle or container and keep it for the crew.',
    steps: [
      'Find what was taken and keep the packaging, so the crew knows exactly what it was and how much.',
      'If a chemical is on the skin or in the eyes, rinse with plenty of running water.',
      'Keep them awake and talking if you can.',
      'If they become drowsy but are breathing, put them in the recovery position.',
    ],
    avoid: ['Do not make them vomit.', 'Do not give milk, salt water or any home remedy.'],
    offersCprCoach: false,
  },
  PAEDIATRIC: {
    id: 'PAEDIATRIC',
    title: 'Child emergency',
    summary: 'Stay with the child, keep them calm, and keep them warm but not hot.',
    steps: [
      'Stay with the child and speak calmly.',
      'If they are having a fit, clear the space around them and cushion their head. Note how long it lasts.',
      'When the fit stops, roll them onto their side.',
      'If they have a high temperature, remove extra layers.',
      'Have their medicines and any health record ready for the crew.',
    ],
    avoid: [
      'Do not hold them down or put anything in their mouth during a fit.',
      'Do not give food or drink if they are drowsy.',
    ],
    offersCprCoach: false,
  },
  PSYCHIATRIC: {
    id: 'PSYCHIATRIC',
    title: 'Mental health crisis',
    summary: 'Stay with them if it is safe to, and keep your voice calm and low.',
    steps: [
      'Keep yourself safe first. If you feel in danger, move away and wait for the crew.',
      'If it is safe, stay with them. Do not leave them alone.',
      'Speak calmly, listen, and do not argue.',
      'If you can do so safely, move anything that could be used to cause harm out of reach.',
      'Make a list of any medicines or substances they may have taken.',
    ],
    avoid: ['Do not argue, threaten or make sudden movements.'],
    offersCprCoach: false,
  },
  OTHER: {
    id: 'GENERAL',
    title: 'While you wait',
    summary: 'Keep them comfortable and still, and watch their breathing.',
    steps: [
      'Keep them in the most comfortable position, and keep them warm.',
      'Watch their breathing. If it stops, start CPR.',
      'If they become drowsy but are breathing, put them in the recovery position.',
    ],
    avoid: ['Do not give food or drink until the crew has seen them.'],
    offersCprCoach: false,
  },
};

/**
 * Things anyone can do to shave seconds off the crew's arrival. A crew that
 * reaches the right building but then hunts for the flat loses minutes that
 * no dispatcher can win back.
 */
export const PREPARE_FOR_CREW: string[] = [
  'Unlock the door and switch on an outside light.',
  'If someone else is there, send them outside to wave the ambulance down.',
  'Shut pets in another room.',
  'Gather their medicines, prescriptions and ID to hand to the crew.',
  'Keep your phone on and the line free; the crew may call you.',
];

/**
 * The guides that apply to a case, most urgent first.
 *
 * Breathing beats everything: if the patient is not breathing, CPR is the only
 * guide shown above the bleeding guide, because without circulation nothing
 * else on the list matters.
 */
export function firstAidGuides(
  emergencyType: EmergencyType,
  vitals: ReportedVitals = {},
): FirstAidGuide[] {
  const guides: FirstAidGuide[] = [];

  if (vitals.breathing === false) guides.push(cprGuide(vitals.patientAgeYears));
  if (vitals.bleedingSeverely) guides.push(SEVERE_BLEEDING);
  if (vitals.conscious === false && vitals.breathing !== false) guides.push(RECOVERY_POSITION);

  // The emergency-specific guide only adds anything if CPR is not already
  // under way; a reader doing compressions should not be scrolling past
  // advice about inhalers.
  if (vitals.breathing !== false) guides.push(BY_EMERGENCY[emergencyType]);

  return guides;
}

/** The CPR guide on its own, for when a patient deteriorates after the call. */
export function cprGuideFor(ageYears?: number): FirstAidGuide {
  return cprGuide(ageYears);
}
