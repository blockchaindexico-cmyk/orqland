// [HOST SHIM] [DEMO] Harness-only dev identity. A demo frame (iframe opened with ?as=<orq_users.id>) keeps its own user
// in window.name, so the phone-sized Run app can act as an agent while the page around it stays the workspace owner.
export const DEV_USER_KEY = 'orq.devUserId';
const FRAME_PREFIX = 'orq-demo-frame:';

export function frameUserId(): string | null {
  if (typeof window === 'undefined') return null;
  const asParam = new URLSearchParams(window.location.search).get('as');
  if (asParam) {
    window.name = `${FRAME_PREFIX}${asParam}`;
    return asParam;
  }
  return window.name.startsWith(FRAME_PREFIX) ? window.name.slice(FRAME_PREFIX.length) : null;
}

/** True inside the demo's embedded phone frame (or any iframe). */
export function isDemoFrame(): boolean {
  if (typeof window === 'undefined') return false;
  return frameUserId() !== null || window.self !== window.top;
}

export function currentDevUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return frameUserId() ?? window.localStorage.getItem(DEV_USER_KEY);
}
