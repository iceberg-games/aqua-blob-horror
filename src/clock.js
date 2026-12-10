// Game clock. Normally real time. With ?capture=1 (demo recording) time only moves when the
// recorder calls window.__advance(ms), so slow headless rendering still makes a smooth video.
const manual = new URLSearchParams(location.search).has('capture');
export const clock = { manual, t: 1000, now() { return manual ? this.t : performance.now(); } };
