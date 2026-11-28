// [DEMO] Demo branch only — never merged.
'use client';

import '@/styles/ops-theme.css';
import { Check, Crosshair, ExternalLink, LocateFixed, Loader2, RotateCcw, Send, Smartphone, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { StatusDot } from '@/components/ui/status-dot';
import { gqlErrorMessage } from '@/features/dashboard/common/utils/gqlError';
import { CONFIRM_DELIVERY_RETURNED, RECALL_DELIVERY, UPDATE_DELIVERY_SETTINGS } from '@/features/dashboard/delivery/graphql/delivery.graphql';
import { ORDER_ACTION_MUTATIONS } from '@/features/dashboard/orders/graphql/orders.graphql';
import { DEV_USER_KEY } from '@/lib/devUser';
import { cn } from '@/lib/utils';
import { demoApi, useDemoAction, useDemoStatus, type DemoOrder, type DemoStatus, type GpsCommand, type GpsPreset, type GpsReport } from './demo.data';
import { distanceM } from './demoGeolocation';
import { LocationPicker, type LatLng, type PickerMarker } from './LocationPicker';

const TERMINAL = ['DELIVERED', 'PICKED_UP', 'CANCELLED', 'REJECTED', 'RETURNED'];
const PRESETS = [
  { label: 'Chennai Central', lat: 13.0827, lng: 80.2707 },
  { label: 'T. Nagar', lat: 13.0418, lng: 80.2341 },
  { label: 'Anna Nagar', lat: 13.085, lng: 80.2101 },
  { label: 'Bengaluru MG Road', lat: 12.9755, lng: 77.6066 },
  { label: 'Mumbai Bandra', lat: 19.0596, lng: 72.8295 },
];
const label = (s: string | null | undefined) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '—');

/**
 * One screen to present the delivery-agent app end to end: edit the workspace location (and its 50 m pickup area),
 * set up the demo agents, send a delivery, steer the agent's GPS, and drive the workspace side — next to a live
 * Orqland Run phone acting as the agent.
 */
export function DemoPage() {
  const status = useDemoStatus(2000);
  const s = status.data;
  const [agentId, setAgentId] = useState<string | null>(null);
  const [phoneGps, setPhoneGps] = useState<GpsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const phone = useRef<HTMLIFrameElement>(null);

  // The page acts as the workspace owner; the phone frame acts as the agent (its own ?as= identity).
  useEffect(() => {
    try {
      if (s && window.localStorage.getItem(DEV_USER_KEY) !== s.ownerUserId) window.localStorage.setItem(DEV_USER_KEY, s.ownerUserId);
    } catch {
      /* storage blocked — the dev switcher still works */
    }
  }, [s]);
  useEffect(() => {
    if (!agentId && s?.agents[0]) setAgentId(s.agents[0].userId);
  }, [s, agentId]);
  useEffect(() => {
    const onMessage = (e: MessageEvent<GpsReport>) => {
      if (e.origin === window.location.origin && e.data?.source === 'orq-demo-run') setPhoneGps(e.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const wrap = <V,>(fn: (v: V) => Promise<unknown>) => async (v: V) => {
    setError(null);
    try {
      return await fn(v);
    } catch (e) {
      setError(gqlErrorMessage(e));
      throw e;
    }
  };
  const prepare = useDemoAction(wrap(() => demoApi.prepare()));
  const reset = useDemoAction(wrap(() => demoApi.reset()));
  const send = useDemoAction(wrap((v: { agentUserId?: string; markPrepared?: boolean }) => demoApi.send(v)));
  const act = useDemoAction(wrap((v: { doc: string; vars: Record<string, unknown> }) => demoApi.run(v.doc, v.vars)));

  const gps = (preset: GpsPreset) => {
    const msg: GpsCommand = { source: 'orq-demo', type: 'gps', preset };
    phone.current?.contentWindow?.postMessage(msg, window.location.origin);
  };

  if (status.isError) {
    return (
      <div className="ops-theme mx-auto max-w-2xl rounded-xl border border-dashed border-amber-500 bg-card p-6">
        <h1 className="text-xl font-semibold">Delivery demo</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">{gqlErrorMessage(status.error)}</p>
        <p className="mt-2 text-[13px]">
          Start the engine with <code>DEMO_MODE=true</code> in <code>orqland-engine/.env</code>, and choose <b>Shaju (workspace owner)</b> in the Dev selector.
        </p>
      </div>
    );
  }
  if (!s) return <Loader2 className="mx-auto mt-20 size-6 animate-spin" />;

  const order = s.orders.find((o) => !TERMINAL.includes(o.orderStatus)) ?? s.orders[0] ?? null;
  const agent = s.agents.find((a) => a.userId === agentId) ?? s.agents[0];
  const ready = s.agents.every((a) => a.agentStatus === 'ACTIVE' && a.connectionStatus === 'ACTIVE');

  return (
    <div className="ops-theme space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Delivery agent demo</h1>
          <p className="text-[13px] text-muted-foreground">Workspace on the left, the agent’s Orqland Run app on the right. Everything goes through the real API.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => reset.mutate(undefined)} disabled={reset.isPending}>
            {reset.isPending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Reset demo
          </Button>
          <Button onClick={() => prepare.mutate(undefined)} disabled={prepare.isPending}>
            {prepare.isPending ? <Loader2 className="size-4 animate-spin" /> : <UserCheck className="size-4" />} {ready ? 'Agents ready' : 'Set up demo agents'}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-4">
          <LocationCard s={s} agentPos={phoneGps?.lat != null ? { lat: phoneGps.lat, lng: phoneGps.lng! } : null} onError={setError} />

          <Panel title="2 · Agents and delivery" description="Set up the agents once, pick who the phone shows, then send a delivery.">
            <div className="divide-y divide-border">
              {s.agents.map((a) => (
                <label key={a.userId} className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3">
                  <input type="radio" name="demo-agent" checked={a.userId === agent?.userId} onChange={() => setAgentId(a.userId)} />
                  <span className="min-w-[140px] flex-1">
                    <span className="block text-[13.5px] font-medium">{a.displayName}</span>
                    <span className="block font-mono text-[11.5px] text-muted-foreground">{a.orqUserId}</span>
                  </span>
                  <StatusDot tone={a.agentStatus === 'ACTIVE' ? 'good' : 'idle'} label={a.agentStatus ? `KYC ${label(a.agentStatus)}` : 'Not registered'} />
                  <StatusDot tone={a.connectionStatus === 'ACTIVE' ? 'good' : 'idle'} label={a.connectionStatus ? `Connection ${label(a.connectionStatus)}` : 'Not connected'} />
                  <StatusDot tone={a.availability === 'ONLINE' ? 'live' : a.availability === 'BUSY' ? 'warning' : 'idle'} label={label(a.availability ?? 'OFFLINE')} />
                  <span className="w-28 text-right text-[12px] tabular-nums text-muted-foreground">
                    {(() => {
                      // The phone's own position is live; the engine's copy follows with the next ping (~10 s).
                      const live = a.userId === agent?.userId && phoneGps?.distanceToPickupM != null ? phoneGps.distanceToPickupM : null;
                      const m = live ?? a.distanceFromPickupM;
                      return m != null ? `${m.toLocaleString('en-IN')} m away` : 'no GPS yet';
                    })()}
                  </span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
              <Button onClick={() => send.mutate({ agentUserId: agent?.userId })} disabled={!ready || send.isPending || !agent}>
                {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send a delivery to {agent?.displayName.split(' ')[0]}
              </Button>
              <Button variant="outline" onClick={() => send.mutate({})} disabled={!ready || send.isPending}>
                Auto-assign
              </Button>
              <span className="text-[12px] text-muted-foreground">The customer orders (cash on delivery), the workspace accepts and starts preparing, then the delivery is offered.</span>
            </div>
            {order && <OrderBox order={order} act={(doc, vars) => act.mutate({ doc, vars })} busy={act.isPending} />}
          </Panel>

          <Panel title="3 · Move the agent" description={`Steers the phone’s GPS. Pickup can only be confirmed within ${s.geofenceMeters} m of the workspace — the engine checks it too.`}>
            <div className="flex flex-wrap gap-2 p-4">
              {(
                [
                  ['far', '1.5 km away'],
                  ['drive-pickup', 'Drive to the workspace (20 s)'],
                  ['outside', `${s.geofenceMeters * 4} m away (blocked)`],
                  ['near', `${Math.round(s.geofenceMeters * 0.6)} m away (allowed)`],
                  ['pickup', 'At the workspace'],
                  ['drive-customer', 'Drive to the customer (30 s)'],
                  ['customer', 'At the customer'],
                  ['real', 'Phone’s real GPS'],
                ] as [GpsPreset, string][]
              ).map(([key, text]) => (
                <Button key={key} size="sm" variant={key === 'real' ? 'ghost' : 'outline'} onClick={() => gps(key)}>
                  {text}
                </Button>
              ))}
            </div>
            <p className="border-t border-border px-4 py-2 text-[12px] text-muted-foreground">
              Phone GPS: {phoneGps ? (phoneGps.mode === 'sim' ? `simulated — ${phoneGps.label ?? 'waiting'}` : 'real device GPS') : 'waiting for the phone…'}
              {phoneGps?.distanceToPickupM != null && ` · ${phoneGps.distanceToPickupM} m from the workspace`}
            </p>
          </Panel>

          <Walkthrough s={s} order={order} agentId={agent?.userId ?? null} liveDistanceM={phoneGps?.distanceToPickupM ?? null} />
        </div>

        <div className="space-y-2 xl:sticky xl:top-4 xl:self-start">
          <div className="flex items-center justify-between text-[13px]">
            <span className="flex items-center gap-1.5 font-medium">
              <Smartphone className="size-4" /> Orqland Run · {agent?.displayName}
            </span>
            {agent && (
              <a href={`/orqland-run?as=${agent.userId}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12px] text-muted-foreground underline underline-offset-2">
                Open in a new tab <ExternalLink className="size-3" />
              </a>
            )}
          </div>
          <div className="mx-auto w-[390px] max-w-full overflow-hidden rounded-[36px] border-[10px] border-neutral-900 bg-neutral-900 shadow-xl">
            {agent && <iframe key={agent.userId} ref={phone} title={`Orqland Run as ${agent.displayName}`} src={`/orqland-run?as=${agent.userId}`} className="h-[780px] w-full rounded-[26px] bg-white" allow="camera; geolocation" />}
          </div>
          <p className="text-[11.5px] text-muted-foreground">
            On a real phone, open <code>/orqland-run?as=&lt;agent id&gt;</code> over HTTPS (the camera and GPS need a secure origin); its “Demo GPS” button works the same way.
          </p>
        </div>
      </div>
    </div>
  );
}

function LocationCard({ s, agentPos, onError }: { s: DemoStatus; agentPos: LatLng | null; onError: (m: string | null) => void }) {
  const [target, setTarget] = useState<'workspace' | 'customer'>('workspace');
  const saved = useMemo<LatLng | null>(
    () => (target === 'workspace' ? (s.pickupLat != null ? { lat: s.pickupLat, lng: s.pickupLng! } : null) : s.customerLat != null ? { lat: s.customerLat, lng: s.customerLng! } : null),
    [target, s.pickupLat, s.pickupLng, s.customerLat, s.customerLng],
  );
  const [draft, setDraft] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => setDraft(null), [target]);
  const value = draft ?? saved ?? PRESETS[0];
  const dirty = !!draft && (!saved || distanceM(draft, saved) > 0);

  const save = useDemoAction(async (v: LatLng) => {
    onError(null);
    try {
      if (target === 'workspace') await demoApi.run(UPDATE_DELIVERY_SETTINGS, { input: { orqspaceId: s.orqspaceId, pickupLat: v.lat, pickupLng: v.lng } });
      else await demoApi.setCustomer(v);
      setDraft(null);
    } catch (e) {
      onError(gqlErrorMessage(e));
    }
  });

  const markers: PickerMarker[] = [
    ...s.agents.filter((a) => a.lastLat != null).map((a) => ({ id: a.userId, lat: a.lastLat!, lng: a.lastLng!, label: `${a.displayName} (last GPS)`, kind: 'agent' as const })),
    ...(agentPos ? [{ id: 'phone', ...agentPos, label: 'Phone (simulated GPS)', kind: 'agent' as const }] : []),
    ...(target === 'workspace' && s.customerLat != null ? [{ id: 'customer', lat: s.customerLat, lng: s.customerLng!, label: 'Customer drop-off', kind: 'customer' as const }] : []),
  ];

  const locate = () => {
    if (!navigator.geolocation) return onError('This browser has no location access — click the map or enter coordinates.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setDraft({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) });
      },
      (e) => {
        setLocating(false);
        onError(e.code === e.PERMISSION_DENIED ? 'Location permission was denied — click the map or enter coordinates.' : 'Could not read your location.');
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  return (
    <Panel
      title="1 · Workspace location"
      description={`Where agents collect orders. The green ring is the ${s.geofenceMeters} m pickup area — set it to where you are to test it for real.`}
      actions={
        <div className="flex rounded-md border border-border p-0.5 text-[12px]" role="tablist" aria-label="What to place">
          {(['workspace', 'customer'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={target === t} onClick={() => setTarget(t)} className={cn('rounded px-2.5 py-1', target === t ? 'bg-foreground text-background' : 'text-muted-foreground')}>
              {t === 'workspace' ? 'Workspace' : 'Customer drop-off'}
            </button>
          ))}
        </div>
      }
    >
      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <LocationPicker value={value} onChange={setDraft} radiusM={target === 'workspace' ? s.geofenceMeters : 25} markers={markers} />
        <div className="space-y-3 text-[13px]">
          <p className="text-muted-foreground">{target === 'workspace' ? (s.pickupLabel ?? 'No address yet') : (s.customerLabel ?? '—')}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11.5px] text-muted-foreground">Latitude</span>
              <Input inputMode="decimal" value={value.lat} onChange={(e) => Number.isFinite(Number(e.target.value)) && setDraft({ ...value, lat: Number(e.target.value) })} />
            </label>
            <label className="space-y-1">
              <span className="text-[11.5px] text-muted-foreground">Longitude</span>
              <Input inputMode="decimal" value={value.lng} onChange={(e) => Number.isFinite(Number(e.target.value)) && setDraft({ ...value, lng: Number(e.target.value) })} />
            </label>
          </div>
          <Button variant="outline" className="w-full" onClick={locate} disabled={locating}>
            {locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />} Use my current location
          </Button>
          <div className="space-y-1">
            <p className="text-[11.5px] text-muted-foreground">Presets</p>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => setDraft({ lat: p.lat, lng: p.lng })} className="rounded-full border border-border px-2 py-0.5 text-[11.5px] hover:bg-muted">
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <Button className="w-full" disabled={!dirty || save.isPending} onClick={() => draft && save.mutate(draft)}>
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Crosshair className="size-4" />} Save {target === 'workspace' ? 'workspace location' : 'drop-off'}
          </Button>
          {target === 'workspace' && <p className="text-[11.5px] text-muted-foreground">New deliveries use the new point. A delivery already in progress keeps the pickup point it was created with.</p>}
        </div>
      </div>
    </Panel>
  );
}

function OrderBox({ order, act, busy }: { order: DemoOrder; act: (doc: string, vars: Record<string, unknown>) => void; busy: boolean }) {
  const [reason, setReason] = useState('Customer called to cancel');
  const t = order.taskStatus;
  const live = !TERMINAL.includes(order.orderStatus);
  return (
    <div className="space-y-3 border-t border-border bg-muted/30 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href={`/orders?order=${order.orderId}`} className="font-mono text-[13px] font-semibold underline underline-offset-2">
          {order.orderNumber}
        </Link>
        <StatusDot tone={live ? 'live' : order.orderStatus === 'DELIVERED' ? 'good' : 'idle'} label={`Order ${label(order.orderStatus)}`} />
        {t && <StatusDot tone={t === 'DELIVERED' ? 'good' : t === 'RECALLED' ? 'warning' : 'live'} label={`Delivery ${label(t)}`} />}
        {order.agentName && <span className="text-[12px] text-muted-foreground">Agent: {order.agentName}</span>}
        {order.deliveryOtp && live && (
          <span className="ml-auto rounded-md border border-border bg-background px-2 py-1 text-[12px]">
            Customer’s delivery code <b className="ml-1 font-mono text-[15px] tracking-[0.2em]">{order.deliveryOtp}</b>
          </span>
        )}
      </div>
      {live && (
        <div className="flex flex-wrap items-center gap-2">
          {['ACCEPTED', 'PREPARING'].includes(order.orderStatus) && (
            <Button size="sm" disabled={busy} onClick={() => act(ORDER_ACTION_MUTATIONS.markOrderReady, { input: { orderId: order.orderId } })}>
              Mark order prepared
            </Button>
          )}
          {(t === 'PICKED_UP' || t === 'IN_TRANSIT') && (
            <>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Recall reason" className="h-8 w-56" />
              <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => act(RECALL_DELIVERY, { input: { taskId: order.taskId, reason } })}>
                Recall delivery
              </Button>
            </>
          )}
          {t === 'RECALLED' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(CONFIRM_DELIVERY_RETURNED, { input: { taskId: order.taskId } })}>
              Goods are back (confirm return)
            </Button>
          )}
          {order.orderStatus === 'DELIVERY_RECALLED' && t === 'RETURNED_TO_ORIGIN' && (
            <>
              <Button size="sm" disabled={busy} onClick={() => act(ORDER_ACTION_MUTATIONS.reopenOrderForFulfilment, { input: { orderId: order.orderId } })}>
                Reassign (back to ready)
              </Button>
              <Button size="sm" variant="destructive" disabled={busy || !reason.trim()} onClick={() => act(ORDER_ACTION_MUTATIONS.cancelOrderByWorkspace, { input: { orderId: order.orderId, reason } })}>
                Cancel order
              </Button>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Cancellation reason shown to the customer" className="h-8 w-56" />
            </>
          )}
          <span className="text-[11.5px] text-muted-foreground">Everything else happens in the phone: accept, pickup, start trip, complete with the code and a photo.</span>
        </div>
      )}
    </div>
  );
}

function Walkthrough({ s, order, agentId, liveDistanceM }: { s: DemoStatus; order: DemoOrder | null; agentId: string | null; liveDistanceM: number | null }) {
  const a = s.agents.find((x) => x.userId === agentId);
  const t = order?.taskStatus ?? '';
  const after = (list: string[]) => list.includes(t);
  const steps: { text: string; done: boolean; hint: string }[] = [
    { text: 'Agents registered and connected', done: s.agents.every((x) => x.agentStatus === 'ACTIVE' && x.connectionStatus === 'ACTIVE'), hint: '“Set up demo agents” (mock KYC, invitation accepted)' },
    { text: 'Agent goes online', done: a?.availability === 'ONLINE' || a?.availability === 'BUSY', hint: 'Phone → Home → Go online (GPS is required)' },
    { text: 'Delivery offered', done: !!order && !!t && t !== 'PENDING_ASSIGNMENT', hint: '“Send a delivery”' },
    { text: 'Agent accepts the offer', done: after(['ACCEPTED', 'ARRIVING_AT_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'RECALLED', 'RETURNED_TO_ORIGIN']), hint: 'Phone → the offer card → Accept' },
    { text: `Within ${s.geofenceMeters} m of the workspace`, done: (liveDistanceM ?? a?.distanceFromPickupM ?? Infinity) <= s.geofenceMeters || after(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']), hint: 'Try “200 m away” first: Confirm pickup stays locked' },
    { text: 'Workspace marks the order prepared', done: !!order && !['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.orderStatus), hint: '“Mark order prepared” above' },
    { text: 'Picked up', done: after(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']), hint: 'Phone → Confirm pickup' },
    { text: 'On the way to the customer', done: after(['IN_TRANSIT', 'DELIVERED']), hint: 'Phone → Start trip, then “Drive to the customer”' },
    { text: 'Delivered with the code and a photo', done: t === 'DELIVERED', hint: 'Phone → Complete: enter the customer’s code, take the photo, confirm cash' },
  ];
  return (
    <Panel title="4 · Walkthrough" description="Ticks itself as you go. Optional: recall the delivery after pickup to show the return flow.">
      <ol className="divide-y divide-border">
        {steps.map((st, i) => (
          <li key={st.text} className="flex items-start gap-3 px-4 py-2.5">
            <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px]', st.done ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground')}>
              {st.done ? <Check className="size-3" /> : i + 1}
            </span>
            <span>
              <span className={cn('block text-[13px]', st.done && 'text-muted-foreground line-through')}>{st.text}</span>
              <span className="block text-[11.5px] text-muted-foreground">{st.hint}</span>
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
