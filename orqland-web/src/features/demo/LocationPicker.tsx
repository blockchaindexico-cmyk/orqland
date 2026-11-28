// [DEMO] Demo branch only — never merged.
'use client';

import 'mapbox-gl/dist/mapbox-gl.css';
import { Minus, Plus, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapboxMap, Marker } from 'mapbox-gl';
import { cn } from '@/lib/utils';
import { distanceM, offsetPoint } from './demoGeolocation';

export type LatLng = { lat: number; lng: number };
export interface PickerMarker extends LatLng {
  id: string;
  label: string;
  kind: 'agent' | 'customer' | 'me';
}

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
const STYLE = process.env.NEXT_PUBLIC_MAPBOX_STYLE ?? 'mapbox://styles/mapbox/light-v11';

/**
 * Click (or drag the pin) to place a point; the ring shows the pickup geofence around it. Mapbox GL with
 * NEXT_PUBLIC_MAPBOX_TOKEN, otherwise a metre grid centred on the point so the 50 m area stays testable offline.
 */
export function LocationPicker(props: { value: LatLng; onChange: (v: LatLng) => void; radiusM: number; markers: PickerMarker[]; className?: string }) {
  return TOKEN ? <MapboxPicker {...props} token={TOKEN} /> : <GridPicker {...props} />;
}

function circle(center: LatLng, radiusM: number) {
  const ring = Array.from({ length: 65 }, (_, i) => {
    const p = offsetPoint(center, radiusM, (i * 360) / 64);
    return [p.lng, p.lat];
  });
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } };
}

function MapboxPicker({ value, onChange, radiusM, markers, className, token }: Parameters<typeof LocationPicker>[0] & { token: string }) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapboxMap | null>(null);
  const pin = useRef<Marker | null>(null);
  const others = useRef<Marker[]>([]);
  const lib = useRef<typeof import('mapbox-gl') | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ id: string; place_name: string; center: [number, number] }[]>([]);

  useEffect(() => {
    let disposed = false;
    void import('mapbox-gl').then((mod) => {
      const mapboxgl = mod.default ?? mod;
      if (disposed || !host.current || map.current) return;
      lib.current = mapboxgl as never;
      mapboxgl.accessToken = token;
      const m = new mapboxgl.Map({ container: host.current, style: STYLE, center: [value.lng, value.lat], zoom: 17 });
      m.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
      m.on('load', () => {
        m.addSource('fence', { type: 'geojson', data: circle(value, radiusM) });
        m.addLayer({ id: 'fence-fill', type: 'fill', source: 'fence', paint: { 'fill-color': '#0b8a0b', 'fill-opacity': 0.12 } });
        m.addLayer({ id: 'fence-line', type: 'line', source: 'fence', paint: { 'line-color': '#0b8a0b', 'line-width': 2 } });
        setReady(true);
      });
      m.on('click', (e) => change.current({ lat: Number(e.lngLat.lat.toFixed(6)), lng: Number(e.lngLat.lng.toFixed(6)) }));
      const el = document.createElement('div');
      el.innerHTML = '<span style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;background:#0b0b0b;color:#fff;border-radius:6px;font:600 12px/1 Inter,sans-serif;box-shadow:0 0 0 3px #fff">P</span>';
      pin.current = new mapboxgl.Marker({ element: el, draggable: true }).setLngLat([value.lng, value.lat]).addTo(m);
      pin.current.on('dragend', () => {
        const p = pin.current!.getLngLat();
        change.current({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
      });
      map.current = m;
    });
    return () => {
      disposed = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    pin.current?.setLngLat([value.lng, value.lat]);
    (m.getSource('fence') as GeoJSONSource | undefined)?.setData(circle(value, radiusM));
    if (!m.getBounds()?.contains([value.lng, value.lat])) m.easeTo({ center: [value.lng, value.lat], duration: 300 });
  }, [value, radiusM, ready]);

  useEffect(() => {
    const m = map.current;
    const mapboxgl = lib.current;
    if (!m || !mapboxgl || !ready) return;
    others.current.forEach((mk) => mk.remove());
    others.current = markers.map((p) => {
      const el = document.createElement('div');
      el.title = p.label;
      el.innerHTML =
        p.kind === 'customer'
          ? '<span style="display:flex;align-items:center;justify-content:center;width:22px;height:22px;background:#fff;border:2px solid #0b0b0b;border-radius:999px;font:600 11px/1 Inter,sans-serif">D</span>'
          : '<span style="display:block;width:16px;height:16px;background:#0b0b0b;border:2px solid #fff;border-radius:999px;box-shadow:0 0 0 4px rgba(11,138,11,.3)"></span>';
      return new mapboxgl.Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new mapboxgl.Popup({ offset: 12, closeButton: false }).setText(p.label)).addTo(m);
    });
  }, [markers, ready]);

  const search = async () => {
    if (!query.trim()) return;
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?limit=5&proximity=${value.lng},${value.lat}&access_token=${encodeURIComponent(token)}`;
    const body = (await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { features?: { id: string; place_name: string; center: [number, number] }[] } | null;
    setResults(body?.features ?? []);
  };

  return (
    <div className={cn('space-y-2', className)}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a place or address" aria-label="Search a place" className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-[13px]" />
        <button type="submit" className="flex h-9 items-center gap-1 rounded-md border border-border px-3 text-[13px]">
          <Search className="size-4" /> Search
        </button>
      </form>
      {results.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border text-[12.5px]">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  onChange({ lat: Number(r.center[1].toFixed(6)), lng: Number(r.center[0].toFixed(6)) });
                  map.current?.easeTo({ center: r.center, zoom: 17 });
                  setResults([]);
                }}
              >
                {r.place_name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div ref={host} role="application" aria-label="Click the map to place the workspace" className="h-[360px] w-full overflow-hidden rounded-lg border border-border" />
    </div>
  );
}

const SPANS = [200, 600, 2000, 6000];

/** No Mapbox token: a local metre grid around the point (north up). Click anywhere to move the point there. */
function GridPicker({ value, onChange, radiusM, markers, className }: Parameters<typeof LocationPicker>[0]) {
  const [spanIdx, setSpanIdx] = useState(1);
  const span = SPANS[spanIdx];
  const size = 360;
  const scale = size / span; // px per metre
  const toXY = (p: LatLng) => {
    const dx = distanceM(value, { lat: value.lat, lng: p.lng }) * Math.sign(p.lng - value.lng);
    const dy = distanceM(value, { lat: p.lat, lng: value.lng }) * Math.sign(p.lat - value.lat);
    return { x: size / 2 + dx * scale, y: size / 2 - dy * scale };
  };
  const grid = span <= 600 ? 50 : span <= 2000 ? 250 : 1000;
  const lines = Math.floor(span / 2 / grid);

  return (
    <div className={cn('space-y-2', className)}>
      <div className="relative">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-[360px] w-full cursor-crosshair rounded-lg border border-border bg-[#f6f6f4]"
          role="application"
          aria-label="Click to place the workspace (grid map — add NEXT_PUBLIC_MAPBOX_TOKEN for a street map)"
          onClick={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const x = ((e.clientX - r.left) / r.width) * size - size / 2;
            const y = size / 2 - ((e.clientY - r.top) / r.height) * size;
            const meters = Math.hypot(x, y) / scale;
            const bearing = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
            onChange(offsetPoint(value, meters, bearing));
          }}
        >
          {Array.from({ length: lines * 2 + 1 }, (_, i) => (i - lines) * grid).map((m) => (
            <g key={m} stroke="#dcdcd6" strokeWidth={m === 0 ? 1.5 : 1}>
              <line x1={size / 2 + m * scale} y1={0} x2={size / 2 + m * scale} y2={size} />
              <line x1={0} y1={size / 2 - m * scale} x2={size} y2={size / 2 - m * scale} />
            </g>
          ))}
          <circle cx={size / 2} cy={size / 2} r={radiusM * scale} fill="#0b8a0b" fillOpacity={0.12} stroke="#0b8a0b" strokeWidth={2} />
          {markers.map((p) => {
            const { x, y } = toXY(p);
            if (x < -10 || y < -10 || x > size + 10 || y > size + 10) return null;
            return (
              <g key={p.id} transform={`translate(${x},${y})`}>
                <title>{p.label}</title>
                {p.kind === 'customer' ? (
                  <>
                    <circle r={10} fill="#fff" stroke="#0b0b0b" strokeWidth={2} />
                    <text textAnchor="middle" dy={4} fontSize={10} fontWeight={600}>
                      D
                    </text>
                  </>
                ) : (
                  <>
                    <circle r={12} fill="#0b8a0b" opacity={0.25} />
                    <circle r={7} fill="#0b0b0b" stroke="#fff" strokeWidth={2} />
                  </>
                )}
              </g>
            );
          })}
          <g transform={`translate(${size / 2},${size / 2})`}>
            <rect x={-12} y={-12} width={24} height={24} rx={5} fill="#0b0b0b" stroke="#fff" strokeWidth={2} />
            <text textAnchor="middle" dy={4} fill="#fff" fontSize={11} fontWeight={600}>
              P
            </text>
          </g>
          <text x={8} y={size - 8} fontSize={10} fill="#6b6b66">
            grid {grid} m · ring {radiusM} m · N ↑
          </text>
        </svg>
        <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-md border border-border bg-background">
          <button type="button" aria-label="Zoom in" className="p-1.5 hover:bg-muted disabled:opacity-40" disabled={spanIdx === 0} onClick={() => setSpanIdx((i) => Math.max(0, i - 1))}>
            <Plus className="size-4" />
          </button>
          <button type="button" aria-label="Zoom out" className="border-t border-border p-1.5 hover:bg-muted disabled:opacity-40" disabled={spanIdx === SPANS.length - 1} onClick={() => setSpanIdx((i) => Math.min(SPANS.length - 1, i + 1))}>
            <Minus className="size-4" />
          </button>
        </div>
      </div>
      <p className="text-[11.5px] text-muted-foreground">Grid map (no Mapbox token). Click to move the pin; the green ring is the pickup area. Markers outside the view are hidden — zoom out to see them.</p>
    </div>
  );
}
