// Server clock. MANUAL_CLOCK=1 (demo recording only) lets a recorder step time with /__advance?ms=N.
export const manual = !!process.env.MANUAL_CLOCK;
let vt = 1000;
export function nowMs() { return manual ? vt : performance.now(); }
export function advanceMs(ms) { vt += ms; }
