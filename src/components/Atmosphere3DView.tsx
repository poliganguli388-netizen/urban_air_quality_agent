import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Wind } from 'lucide-react';
import { getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot } from '../types/airQuality';
import {
  createAtmosphereScene,
  type AtmosphereSceneHandle,
  type PlumeLayer,
} from './atmosphere3d/createAtmosphereScene';

interface Atmosphere3DViewProps {
  snapshot: AirQualitySnapshot | null;
}

const PLUME_LAYERS: ReadonlyArray<{ id: PlumeLayer; label: string }> = [
  { id: 'all', label: 'All Pollutants' },
  { id: 'pm25', label: 'PM2.5 Particulates' },
  { id: 'ozone', label: 'Ground Ozone (O₃)' },
  { id: 'no2', label: 'NO₂ Corridor' },
];

export function Atmosphere3DView({ snapshot }: Atmosphere3DViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneHandleRef = useRef<AtmosphereSceneHandle | null>(null);

  const [layer, setLayer] = useState<PlumeLayer>('all');
  const [windBoost, setWindBoost] = useState(1);
  const [dockOpen, setDockOpen] = useState(true);
  const [inspectedTarget, setInspectedTarget] = useState<string>(
    'Hover or click 3D station structures to inspect sensor layers'
  );
  const [resetCounter, setResetCounter] = useState(0);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const layerRef = useRef(layer);
  layerRef.current = layer;
  const windBoostRef = useRef(windBoost);
  windBoostRef.current = windBoost;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handle = createAtmosphereScene({
      container,
      getSnapshot: () => snapshotRef.current,
      getLayer: () => layerRef.current,
      getWindBoost: () => windBoostRef.current,
      onInspectTarget: setInspectedTarget,
    });
    sceneHandleRef.current = handle;

    return () => {
      sceneHandleRef.current = null;
      handle.dispose();
    };
  }, [resetCounter]);

  const handleResetCamera = () => {
    if (sceneHandleRef.current) {
      sceneHandleRef.current.resetCamera();
    } else {
      setResetCounter((c) => c + 1);
    }
  };

  const aqiMeta = getAqiMeta(snapshot?.usAqi ?? null);

  return (
    <div className="bg-[#0B0F1A] border border-slate-200/75 dark:border-white/[0.08] rounded-2xl overflow-hidden shadow-[0_12px_32px_-12px_rgba(15,23,42,0.2)]">
      <div className="px-5 py-3.5 bg-[#121723] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-sm font-bold text-white">
            3D Atmospheric Plume & Station Dispersion
          </h2>
          {snapshot && (
            <span className="text-xs font-mono tabular-nums text-slate-300">
              {snapshot.location.name} · US AQI {snapshot.usAqi ?? 'N/A'} ({aqiMeta.category})
            </span>
          )}
        </div>
        <div aria-live="polite" className="text-xs text-sky-300 font-medium truncate max-w-md">
          {inspectedTarget}
        </div>
      </div>

      <div
        role="region"
        aria-label="Interactive 3D atmospheric plume visualization"
        className="relative w-full h-[520px] bg-slate-950"
      >
        <div ref={mountRef} className="w-full h-full" />

        <div
          aria-label="Pollutant plume color legend"
          className="absolute top-3 left-3 bg-[#121723] border border-white/10 rounded-xl px-3.5 py-2.5 text-[11px] text-slate-200 space-y-1 pointer-events-none"
        >
          <div className="font-semibold text-white">Pollutant Plume Key</div>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
            <span>PM2.5 Fine Particulates ({snapshot?.pollutants.pm2_5 ?? '—'} µg/m³)</span>
          </div>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
            <span>Ozone O₃ Photochemical ({snapshot?.pollutants.ozone ?? '—'} µg/m³)</span>
          </div>
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block" />
            <span>NO₂ Traffic Plume ({snapshot?.pollutants.nitrogen_dioxide ?? '—'} µg/m³)</span>
          </div>
        </div>
      </div>

      <div className="bg-[#121723] border-t border-white/[0.08] px-5 py-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            Dispersion Controls · Wind {snapshot?.weather.windSpeed ?? '—'} km/h @{' '}
            {snapshot?.weather.windDirection ?? '—'}°
          </span>
          <button
            type="button"
            aria-expanded={dockOpen}
            aria-controls="atmosphere-3d-dock"
            onClick={() => setDockOpen((o) => !o)}
            className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {dockOpen ? (
              <>
                Collapse <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                Expand <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        {dockOpen && (
          <div
            id="atmosphere-3d-dock"
            className="mt-2.5 pt-2.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
          >
            <div
              role="group"
              aria-label="Pollutant plume layer filter"
              className="flex flex-wrap items-center gap-1.5"
            >
              {PLUME_LAYERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={layer === item.id}
                  onClick={() => setLayer(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                    layer === item.id
                      ? 'bg-sky-500 text-slate-950 border-sky-500'
                      : 'bg-[#0B0F18] text-slate-300 border-white/[0.08] hover:bg-white/[0.06]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={windBoost > 1}
                onClick={() => setWindBoost((w) => (w === 1 ? 2.2 : 1))}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl border cursor-pointer ${
                  windBoost > 1
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-[#0B0F18] text-slate-300 border-white/[0.08] hover:bg-white/[0.06]'
                }`}
              >
                {windBoost > 1 ? 'Gust Dispersion (2.2x)' : 'Live Wind Speed (1x)'}
              </button>
              <button
                type="button"
                onClick={handleResetCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-white/[0.08] bg-[#0B0F18] text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset View
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
