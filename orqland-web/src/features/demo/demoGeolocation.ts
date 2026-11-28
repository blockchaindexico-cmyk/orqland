// [DEMO] Demo branch only — never merged.
// A GPS simulator for presenting Orqland Run without walking to the shop. When it is on, navigator.geolocation in this
// window reports the simulated position, so the Run app behaves exactly as with a real fix: it goes online with it,
// streams it to the engine (which enforces the 50 m pickup geofence on it) and shows it on the map.
'use client';

export interface DemoFix {
  lat: number;
  lng: number;
  accuracy: number;
}

export interface DemoGpsState {
  mode: 'real' | 'sim';
  fix: DemoFix | null;
  label: string | null;
  driving: boolean;
}

type Watcher = { success: PositionCallback; error?: PositionErrorCallback | null; realId: number | null };

let state: DemoGpsState = { mode: 'real', fix: null, label: null, driving: false };
const listeners = new Set<() => void>();
const watchers = new Map<number, Watcher>();
let nextId = 1;
let real: Geolocation | null = null;
let installed = false;
let driveTimer: ReturnType<typeof setInterval> | null = null;

function toPosition(fix: DemoFix): GeolocationPosition {
  const coords = {
    latitude: fix.lat,
    longitude: fix.lng,
    accuracy: fix.accuracy,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON() {
      return { latitude: fix.lat, longitude: fix.lng, accuracy: fix.accuracy };
    },
  };
  const timestamp = Date.now();
  return { coords, timestamp, toJSON: () => ({ coords: coords.toJSON(), timestamp }) } as GeolocationPosition;
}

function emit() {
  if (state.mode !== 'sim' || !state.fix) return;
  const p = toPosition(state.fix);
  watchers.forEach((w) => w.success(p));
}

function update(next: DemoGpsState) {
  state = next;
  listeners.forEach((l) => l());
  emit();
}

function stopDrive() {
  if (driveTimer) clearInterval(driveTimer);
  driveTimer = null;
}

/** Point `meters` away from `from` in compass direction `bearingDeg`. */
export function offsetPoint(from: { lat: number; lng: number }, meters: number, bearingDeg = 45): { lat: number; lng: number } {
  const R = 6_371_000;
  const b = (bearingDeg * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lng1 = (from.lng * Math.PI) / 180;
  const d = meters / R;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: Number(((lat2 * 180) / Math.PI).toFixed(6)), lng: Number(((lng2 * 180) / Math.PI).toFixed(6)) };
}

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export const demoGps = {
  get: (): DemoGpsState => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Jump to a simulated position (GPS accuracy ±5 m). */
  set(point: { lat: number; lng: number }, label: string) {
    stopDrive();
    update({ mode: 'sim', fix: { ...point, accuracy: 5 }, label, driving: false });
  },
  /** Simulator on, but no position yet (nothing is reported until `set`). Used by the embedded demo phone. */
  hold(label: string) {
    stopDrive();
    update({ mode: 'sim', fix: null, label, driving: false });
  },
  /** Back to the device's real GPS. */
  useReal() {
    stopDrive();
    update({ mode: 'real', fix: null, label: null, driving: false });
  },
  /** Moves in a straight line to `to` over `seconds`, one step per second. */
  drive(to: { lat: number; lng: number }, seconds: number, label: string) {
    stopDrive();
    const from = state.fix ?? { ...to, accuracy: 5 };
    const steps = Math.max(1, Math.round(seconds));
    let i = 0;
    update({ mode: 'sim', fix: { lat: from.lat, lng: from.lng, accuracy: 5 }, label: `Driving: ${label}`, driving: true });
    driveTimer = setInterval(() => {
      i += 1;
      const t = Math.min(1, i / steps);
      const fix = { lat: Number((from.lat + (to.lat - from.lat) * t).toFixed(6)), lng: Number((from.lng + (to.lng - from.lng) * t).toFixed(6)), accuracy: 5 };
      if (t >= 1) {
        stopDrive();
        update({ mode: 'sim', fix, label, driving: false });
      } else update({ ...state, fix });
    }, 1000);
  },
};

/** Replaces navigator.geolocation in this window with one that follows the simulator when it is on. Idempotent. */
export function installDemoGeolocation() {
  if (installed || typeof navigator === 'undefined') return;
  installed = true;
  real = navigator.geolocation ?? null;
  const unavailable = { code: 2, message: 'Position unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError;
  const geo: Geolocation = {
    getCurrentPosition(success, error, options) {
      if (state.mode === 'sim' && state.fix) {
        const p = toPosition(state.fix);
        setTimeout(() => success(p), 30);
      } else if (real) real.getCurrentPosition(success, error, options);
      else error?.(unavailable);
    },
    watchPosition(success, error, options) {
      const id = nextId++;
      const realId = real
        ? real.watchPosition(
            (p) => state.mode === 'real' && success(p),
            (e) => state.mode === 'real' && error?.(e),
            options,
          )
        : null;
      watchers.set(id, { success, error, realId });
      if (state.mode === 'sim' && state.fix) {
        const p = toPosition(state.fix);
        setTimeout(() => success(p), 30);
      }
      return id;
    },
    clearWatch(id) {
      const w = watchers.get(id);
      if (w?.realId !== null && w?.realId !== undefined) real?.clearWatch(w.realId);
      watchers.delete(id);
    },
  };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo });
  // A parked phone still reports its position: keep the engine's "last seen" fresh while simulating.
  setInterval(emit, 5_000);
}
