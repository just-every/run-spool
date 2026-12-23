import { fingerprint } from '../text-fingerprint.ts';
import type { SentryFrame } from './evidence-types.ts';

/** What a frame adds to an error's identity beside its file and function. */
export type FramePlace = (frame: SentryFrame, javascript: boolean) => number | string | null;

export const frameFunction = (frame: SentryFrame) => frame.function ?? frame.raw_function ?? frame.symbol ?? '';
// What runtimes write for a function without a name: ?, anonymous, <anonymous>, <module>, <lambda>, {closure}.
const nameless = /^(?:|\?|anonymous|<[^<>]*>|\{closure\})$/;
/** Minifiers hand out names of one or two characters again and again within one file, so such a name says no more
 * than none: `e` on one line of a bundle and `e` on another are different functions. */
function named(frame: SentryFrame, javascript: boolean) {
  const last = frameFunction(frame).split(/[.\s]/).at(-1)!;
  return !nameless.test(last) && !(javascript && last.length < 3);
}

/** A named function is the place: its line moves whenever someone edits the file above it. Without a name, file and
 * type alone would join every failure in the file's callbacks, and a new one could vanish behind one that was
 * muted. There the text of the failing line tells them apart and moves with the code. It is kept as a digest,
 * because an identity is shown where source is withheld. Without the text, the line number is all there is. */
export const framePlace: FramePlace = (frame, javascript) => {
  if (named(frame, javascript)) return null;
  const text = frame.context_line?.trim();
  return text && !text.includes('{snip}') ? 'line:' + fingerprint([text]) : frame.lineno ?? null;
};

/** The identity up to 0.7.84, where every frame counted by its line. Issues from then keep it. */
export const frameLine: FramePlace = frame => frame.lineno ?? null;
