/**
 * Copy for the "How it works" dialog. Kept as data so the dialog, the README
 * and the mapping code describe the same thing.
 */
export const MAPPING: ReadonlyArray<{ readonly sound: string; readonly form: string }> = [
  {
    sound: 'Loudness',
    form: 'How wide each ring is. Swell a note and the form bulges; whisper and it narrows to a stem.',
  },
  {
    sound: 'Pitch',
    form: 'Colour, arranged around the circle of fifths so a melody in one key paints a harmonious band. Higher notes also sway the form away from its axis and wind it the other way.',
  },
  {
    sound: 'Brightness',
    form: 'How many petals each ring has: a dark "oo" makes a few soft lobes, a bright "ee" makes many fine flutes.',
  },
  {
    sound: 'Spectrum',
    form: 'The fine profile of each ring: energy in 24 frequency bands, wrapped around it and mirrored.',
  },
  {
    sound: 'Noisiness',
    form: 'Grain on the surface and a silvery, desaturated tone, for breaths, whispers and "sss" sounds.',
  },
  { sound: 'Attacks', form: 'A ridge in the surface and a burst of sparks, for plucks, claps and consonants.' },
];
