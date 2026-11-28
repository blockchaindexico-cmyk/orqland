// [DEMO] Demo branch only — never merged.
'use client';

import { Crosshair, MapPin, Navigation, Satellite, X } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isDemoFrame } from '@/lib/devUser';
import { cn } from '@/lib/utils';
import type { RunHome } from '@/features/orqlandRun/types/run.types';
import { useDemoStatus, type GpsCommand, type GpsPreset, type GpsReport } from './demo.data';
import { demoGps, distanceM, installDemoGeolocation, offsetPoint } from './demoGeolocation';

type LatLng = { lat: number; lng: number };

/**
 * Installed during the first render, before the Run app's location effects start. The embedded demo phone starts on
 * the simulator (an iframe has no GPS permission, and a denied real GPS would take the agent offline).
 */
let booted = false;
function bootDemoGps() {
  if (booted || typeof window === 'undefined') return;
  booted = true;
  installDemoGeolocation();
  if (isDemoFrame()) demoGps.hold('Waiting for the demo location…');
}

/**
 * Floating "Demo GPS" control in Orqland Run: jump to the workspace, just inside or outside the pickup geofence, drive
 * to the customer, or go back to the phone's real GPS. The demo page drives the same control over postMessage.
 */
export function DemoGpsPanel({ home }: { home: RunHome | undefined }) {
  const demo = useDemoStatus(15_000);
  const gps = useSyncExternalStore(demoGps.subscribe, demoGps.get, demoGps.get);
  const [open, setOpen] = useState(false);

  // The active job's own coordinates win (they are what the engine checks); otherwise the demo workspace and customer.
  const task = home?.activeTasks[0] ?? home?.openOffers[0]?.task;
  const pickup: LatLng | null = task?.pickupLat != null && task.pickupLng != null ? { lat: task.pickupLat, lng: task.pickupLng } : demo.data?.pickupLat != null ? { lat: demo.data.pickupLat, lng: demo.data.pickupLng! } : null;
  const customer: LatLng | null = task?.dropoffLat != null && task.dropoffLng != null ? { lat: task.dropoffLat, lng: task.dropoffLng } : demo.data?.customerLat != null ? { lat: demo.data.customerLat, lng: demo.data.customerLng! } : null;
  const fence = demo.data?.geofenceMeters ?? 50;

  bootDemoGps();
  // Embedded phone: park the agent 400 m from the workspace once its location is known.
  useEffect(() => {
    const now = demoGps.get();
    if (isDemoFrame() && pickup && now.mode === 'sim' && !now.fix) demoGps.set(offsetPoint(pickup, 400, 200), '400 m from the workspace');
  }, [pickup?.lat, pickup?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const presets = useMemo(() => {
    const list: { key: GpsPreset; label: string; hint: string; run: () => void }[] = [];
    if (pickup) {
      list.push(
        { key: 'pickup', label: 'At the workspace', hint: '0 m — pickup allowed', run: () => demoGps.set(pickup, 'At the workspace') },
        { key: 'near', label: `${Math.round(fence * 0.6)} m away`, hint: `inside the ${fence} m area`, run: () => demoGps.set(offsetPoint(pickup, Math.round(fence * 0.6)), `${Math.round(fence * 0.6)} m from the workspace`) },
        { key: 'outside', label: `${fence * 4} m away`, hint: 'outside — pickup blocked', run: () => demoGps.set(offsetPoint(pickup, fence * 4), `${fence * 4} m from the workspace`) },
        { key: 'far', label: '1.5 km away', hint: 'start of the trip', run: () => demoGps.set(offsetPoint(pickup, 1500, 200), '1.5 km from the workspace') },
        { key: 'drive-pickup', label: 'Drive to the workspace', hint: '20 s', run: () => demoGps.drive(pickup, 20, 'At the workspace') },
      );
    }
    if (customer) {
      list.push(
        { key: 'drive-customer', label: 'Drive to the customer', hint: '30 s', run: () => demoGps.drive(customer, 30, 'At the customer') },
        { key: 'customer', label: 'At the customer', hint: 'drop-off', run: () => demoGps.set(customer, 'At the customer') },
      );
    }
    list.push({ key: 'real', label: 'Use real GPS', hint: 'this phone’s location', run: () => demoGps.useReal() });
    return list;
  }, [pickup?.lat, pickup?.lng, customer?.lat, customer?.lng, fence]); // eslint-disable-line react-hooks/exhaustive-deps

  // Commands from the demo page (same origin only).
  useEffect(() => {
    const onMessage = (e: MessageEvent<GpsCommand>) => {
      if (e.origin !== window.location.origin || e.data?.source !== 'orq-demo' || e.data.type !== 'gps') return;
      presets.find((p) => p.key === e.data.preset)?.run();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [presets]);

  // Report the simulated position back to the demo page.
  const toPickup = gps.fix && pickup ? distanceM(gps.fix, pickup) : null;
  useEffect(() => {
    if (window.parent === window) return;
    const report: GpsReport = { source: 'orq-demo-run', type: 'gps-state', mode: gps.mode, label: gps.label, lat: gps.fix?.lat ?? null, lng: gps.fix?.lng ?? null, distanceToPickupM: toPickup };
    window.parent.postMessage(report, window.location.origin);
  }, [gps, toPickup]);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[66px] z-40 mx-auto flex max-w-[460px] justify-end px-3">
      {open ? (
        <div role="dialog" aria-label="Demo GPS" className="pointer-events-auto w-full rounded-2xl border border-dashed border-amber-500 bg-background p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold">
              <Satellite className="size-4" /> Demo GPS
            </p>
            <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1.5 hover:bg-muted" aria-label="Close demo GPS">
              <X className="size-4" />
            </button>
          </div>
          <p className="mb-2 text-[11.5px] text-muted-foreground">
            {gps.mode === 'sim' ? `Simulated: ${gps.label}` : 'Using this phone’s real GPS'}
            {toPickup !== null && ` · ${toPickup} m from the workspace (pickup needs ≤ ${fence} m)`}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={p.run}
                className={cn('rounded-lg border border-border px-2.5 py-2 text-left hover:bg-muted', p.key === 'real' && 'col-span-2')}
              >
                <span className="block text-[12.5px] font-medium">{p.label}</span>
                <span className="block text-[11px] text-muted-foreground">{p.hint}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-dashed border-amber-500 bg-background/95 px-2.5 py-1 text-[11.5px] font-medium shadow-sm"
        >
          {gps.mode === 'sim' ? (gps.driving ? <Navigation className="size-3.5" /> : <MapPin className="size-3.5" />) : <Crosshair className="size-3.5" />}
          {gps.mode === 'sim' ? `Demo GPS · ${toPickup !== null ? `${toPickup} m` : gps.label}` : 'Demo GPS · real'}
        </button>
      )}
    </div>
  );
}
