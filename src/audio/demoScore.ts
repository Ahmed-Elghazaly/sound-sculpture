/**
 * The score for demo mode: an original ~30-second piece written to show off
 * every mapping in turn: long sung notes (smooth, wide forms), a rising line
 * (colour sweeps round the circle of fifths), staccato plucks (sparks and
 * ridges), breaths (grainy, silvery texture) and a loud climax (the widest
 * part of the sculpture).
 *
 * Times are in beats; {@link DEMO_TEMPO_BPM} converts them to seconds.
 */

export type DemoVoice = 'voice' | 'pluck' | 'breath';

export interface DemoNote {
  /** MIDI note (ignored for breaths, which are unpitched). */
  readonly midi: number;
  readonly start: number;
  readonly length: number;
  /** 0..1 loudness. */
  readonly velocity: number;
  /** 0..1 filter openness: dark "oo" → bright "ee". */
  readonly brightness: number;
  /** 0..1 vibrato depth. */
  readonly vibrato: number;
  readonly voice: DemoVoice;
}

export const DEMO_TEMPO_BPM = 76;

type Step = readonly [midi: number, length: number, velocity?: number, brightness?: number];

/** Lay a phrase of steps end to end starting at `start`. */
function phrase(start: number, steps: readonly Step[], voice: DemoVoice, vibrato: number, legato = 0.96): DemoNote[] {
  let t = start;
  return steps.map(([midi, length, velocity = 0.7, brightness = 0.45]) => {
    const note: DemoNote = { midi, start: t, length: length * legato, velocity, brightness, vibrato, voice };
    t += length;
    return note;
  });
}

const breath = (start: number, length: number, velocity = 0.45): DemoNote => ({
  midi: 0,
  start,
  length,
  velocity,
  brightness: 0.8,
  vibrato: 0,
  voice: 'breath',
});

/** D dorian, built from scratch for this project. */
export const DEMO_SCORE: readonly DemoNote[] = [
  // 1. A slow, low hum: the foot of the sculpture.
  ...phrase(
    0,
    [
      [50, 3, 0.45, 0.2],
      [53, 2, 0.5, 0.25],
      [57, 3, 0.55, 0.3],
    ],
    'voice',
    0.25,
  ),
  breath(8.2, 1.2, 0.35),
  // 2. The line climbs, colours sweep and the form widens.
  ...phrase(
    9.5,
    [
      [57, 1, 0.6, 0.4],
      [60, 1, 0.62, 0.45],
      [62, 1, 0.66, 0.5],
      [64, 1, 0.7, 0.55],
      [65, 2, 0.75, 0.6],
      [69, 3, 0.85, 0.7],
    ],
    'voice',
    0.55,
  ),
  // 3. Plucked arpeggio: sharp attacks throw sparks and carve ridges.
  ...phrase(
    19,
    [
      [62, 0.5, 0.8, 0.8],
      [69, 0.5, 0.75, 0.8],
      [74, 0.5, 0.8, 0.85],
      [69, 0.5, 0.7, 0.8],
      [65, 0.5, 0.8, 0.8],
      [72, 0.5, 0.75, 0.85],
      [77, 0.5, 0.8, 0.9],
      [72, 0.5, 0.7, 0.8],
    ],
    'pluck',
    0,
    0.5,
  ),
  breath(23.2, 0.8, 0.5),
  // 4. Climax: loud, bright, wide vibrato. The widest part of the piece.
  ...phrase(
    24.2,
    [
      [74, 2, 0.95, 0.85],
      [72, 1, 0.9, 0.75],
      [69, 1, 0.85, 0.7],
      [67, 2, 0.8, 0.6],
    ],
    'voice',
    0.8,
  ),
  // 5. Settle back down to the tonic and taper away.
  ...phrase(
    30.2,
    [
      [65, 1, 0.6, 0.45],
      [64, 1, 0.5, 0.35],
      [62, 4, 0.4, 0.2],
    ],
    'voice',
    0.4,
  ),
];

/** Length of one pass through the score, in beats, including a short rest. */
export const DEMO_LENGTH_BEATS = Math.max(...DEMO_SCORE.map((n) => n.start + n.length)) + 2;

export const beatsToSeconds = (beats: number, bpm = DEMO_TEMPO_BPM): number => (beats * 60) / bpm;
