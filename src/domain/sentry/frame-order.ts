// Sentry stores a stack outermost frame first and shows it innermost (the throwing frame) first.
// Every place that lists frames uses this order, so each page agrees with Sentry's.
export const innermostFirst = <T>(frames: readonly T[] | undefined): T[] => [...frames ?? []].reverse();
