import { fingerprint } from '../text-fingerprint.ts';
import type { SentryFrame } from './evidence-types.ts';

/** What a frame adds to an error's identity beside its file and function. `failing` is the innermost frame that counts. */
export type FramePlace = (frame: SentryFrame, javascript: boolean, failing: boolean) => number | string | null;

export const frameFunction = (frame: SentryFrame) => frame.function ?? frame.raw_function ?? frame.symbol ?? '';
// What runtimes write for a function without a name: ?, anonymous, <anonymous>, <module>, <lambda>, {closure}.
const nameless = /^(?:|\?|anonymous|<[^<>]*>|\{closure\})$/;
/** Minifiers hand out names of one or two characters again and again within one file, so such a name says no more
 * than none: `e` on one line of a bundle and `e` on another are different functions. */
function named(frame: SentryFrame, javascript: boolean) {
  const last = frameFunction(frame).split(/[.\s]/).at(-1)!;
  return !nameless.test(last) && !(javascript && last.length < 3);
}

/** The line number never counts where something better is known, because it moves whenever someone edits the file above
 * it. A function on the way to the failure is known by its name. In the function that failed, the text of the failing
 * line tells two faults apart and moves with the code; without that text its name is the place, and its faults are one
 * error. A function without a name is known by the text of its line, else by the line number: file and type alone would
 * join every failure in the file's callbacks, and a new one could vanish behind one that was muted. The text is kept as
 * a digest, because an identity is shown where source is withheld. */
export const framePlace: FramePlace = (frame, javascript, failing) => {
  const nameTells = named(frame, javascript);
  if (nameTells && !failing) return null;
  const text = frame.context_line?.trim();
  if (text && !text.includes('{snip}')) return 'line:' + fingerprint([text]);
  return nameTells ? null : frame.lineno ?? null;
};

/** The identity up to 0.7.84, where every frame counted by its line. Issues from then keep it. */
export const frameLine: FramePlace = frame => frame.lineno ?? null;
