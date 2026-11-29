import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw, Wind } from 'lucide-react';
import { getAqiMeta } from '../constants/auraDefaults';
import type { AirQualitySnapshot } from '../types/airQuality';

interface Atmosphere3DViewProps {
  snapshot: AirQualitySnapshot | null;
}

type PlumeLayer = 'all' | 'pm25' | 'ozone' | 'no2';

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /SwiftShader|llvmpipe|Software/i.test(renderer);
    }
  } catch {
    // Ignore extension lookup errors
  }
  return false;
}

function getAqiHex(aqi: number | null): number {
  if (aqi === null) return 0x38bdf8;
  if (aqi <= 50) return 0x10b981;
  if (aqi <= 100) return 0xf59e0b;
  if (aqi <= 150) return 0xf97316;
  if (aqi <= 200) return 0xef4444;
  return 0xa855f7;
}

export function Atmosphere3DView({ snapshot }: Atmosphere3DViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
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

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 540;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const isSoftware = detectSoftwareGl(gl);

    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;

    const skyColor = new THREE.Color(0x0f172a);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0x0f172a, 0.022);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 180);
    camera.position.set(16, 12, 18);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 8;
    controls.maxDistance = 38;
    controls.target.set(0, 2.5, 0);
    controls.update();
    controlsRef.current = controls;

    // Warm sun key + cool hemisphere bounce
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    sunLight.position.set(14, 22, 10);
    if (!isSoftware) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 60;
      sunLight.shadow.camera.left = -16;
      sunLight.shadow.camera.right = 16;
      sunLight.shadow.camera.top = 16;
      sunLight.shadow.camera.bottom = -16;
    }
    scene.add(sunLight);

    // Base urban plaza slab
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.92,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(new THREE.CylinderGeometry(18, 18.5, 0.6, 36), groundMat);
    ground.position.y = -0.3;
    ground.receiveShadow = !isSoftware;
    ground.userData.label = 'Urban District Ground Plane';
    scene.add(ground);

    const grid = new THREE.GridHelper(32, 24, 0x334155, 0x1e293b);
    grid.position.y = 0.02;
    scene.add(grid);

    // Central Green Park Buffer Ring
    const parkMesh = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 4.4, 32),
      new THREE.MeshStandardMaterial({
        color: 0x14532d,
        roughness: 0.9,
        side: THREE.DoubleSide,
      })
    );
    parkMesh.rotation.x = -Math.PI / 2;
    parkMesh.position.y = 0.03;
    parkMesh.userData.label = 'Clean-Air Vegetative Buffer Ring (Dry Deposition Sink)';
    scene.add(parkMesh);

    // Composite Multi-Part Aura Air Monitoring Tower (8 distinct architectural parts)
    const towerGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.1 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.78 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.7 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 0.7, 8), concreteMat);
    basePlinth.position.y = 0.35;
    basePlinth.castShadow = !isSoftware;
    basePlinth.userData.label = 'Monitoring Station Concrete Plinth';
    towerGroup.add(basePlinth);

    const shelterCabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), darkMetalMat);
    shelterCabin.position.y = 1.35;
    shelterCabin.castShadow = !isSoftware;
    shelterCabin.userData.label = 'CAMS Reference Analyzer Cabinet (PM2.5 / O₃ / NO₂)';
    towerGroup.add(shelterCabin);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 4.4, 12), steelMat);
    mast.position.y = 4.2;
    mast.castShadow = !isSoftware;
    mast.userData.label = '10m Meteorological & Sampling Mast';
    towerGroup.add(mast);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.1, 12, 24), beaconMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 5.4;
    collar.userData.label = 'Live US AQI Optical Status Ring';
    towerGroup.add(collar);

    const laserInlet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.45, 16), steelMat);
    laserInlet.position.y = 6.5;
    laserInlet.userData.label = 'Optical Nephelometer Laser Scattering Inlet';
    towerGroup.add(laserInlet);

    const solarPanel = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.06, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.22, metalness: 0.85 })
    );
    solarPanel.position.set(0.95, 3.2, 0);
    solarPanel.rotation.z = -Math.PI / 6;
    solarPanel.userData.label = 'Station Photovoltaic Power Array';
    towerGroup.add(solarPanel);

    // Rotating Anemometer Head
    const anemometerGroup = new THREE.Group();
    anemometerGroup.position.y = 7.0;
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.05), steelMat);
      const angle = (i * Math.PI * 2) / 3;
      arm.position.set(Math.cos(angle) * 0.42, 0, Math.sin(angle) * 0.42);
      arm.rotation.y = -angle;
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), darkMetalMat);
      cup.position.set(Math.cos(angle) * 0.85, 0, Math.sin(angle) * 0.85);
      anemometerGroup.add(arm, cup);
    }
    towerGroup.add(anemometerGroup);
    scene.add(towerGroup);

    // Procedural Urban City Buildings
    const interactables: THREE.Object3D[] = [
      basePlinth,
      shelterCabin,
      mast,
      collar,
      laserInlet,
      solarPanel,
      parkMesh,
    ];
    const citySpecs = [
      { x: -7.5, z: -6.5, w: 3.2, h: 6.2, d: 3.2, label: 'Transit Corridor Tower A (NO₂ Hotspot)' },
      { x: -8.5, z: 3.2, w: 2.8, h: 4.5, d: 2.8, label: 'Mid-Rise Residential Block B' },
      { x: 7.4, z: -5.8, w: 3.6, h: 7.8, d: 3.0, label: 'Commercial High-Rise C (HEPA HVAC)' },
      { x: 8.2, z: 4.4, w: 3.0, h: 5.1, d: 3.4, label: 'Urban School & Community Complex' },
      { x: -2.4, z: -9.2, w: 4.2, h: 5.4, d: 2.6, label: 'Arterial Avenue Canyon Wall' },
      { x: 3.6, z: 8.8, w: 3.4, h: 4.2, d: 2.8, label: 'Solar-Equipped Clinic Building' },
    ];

    citySpecs.forEach((b, idx) => {
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(b.w, b.h, b.d),
        new THREE.MeshStandardMaterial({
          color: idx % 2 === 0 ? 0x334155 : 0x475569,
          roughness: 0.72,
          metalness: 0.22,
        })
      );
      bldg.position.set(b.x, b.h / 2, b.z);
      bldg.castShadow = !isSoftware;
      bldg.receiveShadow = !isSoftware;
      bldg.userData.label = b.label;
      scene.add(bldg);
      interactables.push(bldg);

      // Rooftop cap
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.6, 0.35, b.d * 0.6),
        darkMetalMat
      );
      cap.position.set(b.x, b.h + 0.175, b.z);
      scene.add(cap);
    });

    // InstancedMesh Atmospheric Plume (900 particles)
    const PARTICLE_COUNT = 900;
    const pGeom = new THREE.IcosahedronGeometry(0.13, 0);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    });
    const instancedPlume = new THREE.InstancedMesh(pGeom, pMat, PARTICLE_COUNT);
    instancedPlume.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    interface ParticleState {
      x: number;
      y: number;
      z: number;
      speedOffset: number;
      phase: number;
      kind: 'pm25' | 'ozone' | 'no2';
      scale: number;
    }

    const particles: ParticleState[] = [];
    const dummy = new THREE.Object3D();
    const colorHelper = new THREE.Color();

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 1.5 + Math.random() * 14.5;
      const kind: ParticleState['kind'] = i % 3 === 0 ? 'pm25' : i % 3 === 1 ? 'ozone' : 'no2';
      particles.push({
        x: Math.cos(angle) * radius,
        y: kind === 'no2' ? 0.4 + Math.random() * 2.5 : 1.0 + Math.random() * 8.5,
        z: Math.sin(angle) * radius,
        speedOffset: 0.6 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        kind,
        scale: 0.6 + Math.random() * 1.1,
      });
    }
    scene.add(instancedPlume);

    // Raycaster for hover/click inspection
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let lastRay = 0;

    const handlePointer = (event: MouseEvent) => {
      const now = Date.now();
      if (now - lastRay < 50) return;
      lastRay = now;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(interactables, false);
      if (hits.length > 0 && hits[0].object.userData.label) {
        setInspectedTarget(String(hits[0].object.userData.label));
        renderer.domElement.style.cursor = 'pointer';
      } else {
        renderer.domElement.style.cursor = 'grab';
      }
    };
    renderer.domElement.addEventListener('mousemove', handlePointer);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 900;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Animation loop with Software WebGL pacing
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const snap = snapshotRef.current;
      const activeLayer = layerRef.current;

      const aqi = snap?.usAqi ?? 45;
      const pm25 = snap?.pollutants.pm2_5 ?? 12;
      const ozone = snap?.pollutants.ozone ?? 45;
      const no2 = snap?.pollutants.nitrogen_dioxide ?? 18;
      const windKmh = (snap?.weather.windSpeed ?? 12) * windBoostRef.current;
      const windDeg = ((snap?.weather.windDirection ?? 240) * Math.PI) / 180;
      const windVx = Math.cos(windDeg) * (0.4 + windKmh * 0.14);
      const windVz = Math.sin(windDeg) * (0.4 + windKmh * 0.14);

      // Update beacon & fog dynamically based on live AQI
      const aqiHex = getAqiHex(snap?.usAqi ?? null);
      beaconMat.color.setHex(aqiHex);
      beaconMat.emissive.setHex(aqiHex);
      const hazeDensity = Math.min(0.055, 0.015 + Math.max(0, aqi) / 9000);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = hazeDensity;
      }

      // Spin anemometer proportional to live wind speed
      anemometerGroup.rotation.y += dt * (0.6 + windKmh * 0.18);

      // Active particle ratio driven by pollutant concentration
      const pmDensity = Math.min(1, Math.max(0.15, pm25 / 85));
      const o3Density = Math.min(1, Math.max(0.15, ozone / 160));
      const no2Density = Math.min(1, Math.max(0.15, no2 / 140));

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];
        p.x += windVx * p.speedOffset * dt;
        p.z += windVz * p.speedOffset * dt;
        p.y += Math.sin(elapsed * 1.3 + p.phase) * 0.25 * dt;

        // Wrap around cylindrical bounds
        if (p.x > 16) p.x = -16;
        if (p.x < -16) p.x = 16;
        if (p.z > 16) p.z = -16;
        if (p.z < -16) p.z = 16;

        const layerVisible = activeLayer === 'all' || activeLayer === p.kind;
        const densityThreshold =
          p.kind === 'pm25' ? pmDensity : p.kind === 'ozone' ? o3Density : no2Density;
        const active = layerVisible && ((i % 100) / 100) <= densityThreshold;

        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(active ? p.scale : 0.0001);
        dummy.updateMatrix();
        instancedPlume.setMatrixAt(i, dummy.matrix);

        if (p.kind === 'pm25') {
          colorHelper.setHex(aqi > 150 ? 0xf97316 : 0xfbbf24);
        } else if (p.kind === 'ozone') {
          colorHelper.setHex(0x38bdf8);
        } else {
          colorHelper.setHex(0xa855f7);
        }
        instancedPlume.setColorAt(i, colorHelper);
      }

      instancedPlume.instanceMatrix.needsUpdate = true;
      if (instancedPlume.instanceColor) instancedPlume.instanceColor.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);

      if (isSoftware) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(tick);
        }, 32);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousemove', handlePointer);
      controls.dispose();
      envTarget.dispose();
      pmrem.dispose();
      pGeom.dispose();
      pMat.dispose();
      renderer.dispose();
    };
  }, [resetCounter]);

  const handleResetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(16, 12, 18);
      controlsRef.current.target.set(0, 2.5, 0);
      controlsRef.current.update();
    } else {
      setResetCounter((c) => c + 1);
    }
  };

  const aqiMeta = getAqiMeta(snapshot?.usAqi ?? null);

  return (
    <div className="bg-[#0B0F1A] border border-slate-200/75 dark:border-white/[0.08] rounded-2xl overflow-hidden shadow-[0_12px_32px_-12px_rgba(15,23,42,0.2)]">
      {/* Top Telemetry Strip (Solid background, not overlapping canvas) */}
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

      {/* WebGL Canvas Mount */}
      <div
        role="region"
        aria-label="Interactive 3D atmospheric plume visualization"
        className="relative w-full h-[520px] bg-slate-950"
      >
        <div ref={mountRef} className="w-full h-full" />

        {/* Legend (opaque solid card, no backdrop-filter over WebGL) */}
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

      {/* Collapsible Bottom Control Dock (solid bg, no backdrop-filter) */}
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
            <div role="group" aria-label="Pollutant plume layer filter" className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Pollutants' },
                  { id: 'pm25', label: 'PM2.5 Particulates' },
                  { id: 'ozone', label: 'Ground Ozone (O₃)' },
                  { id: 'no2', label: 'NO₂ Corridor' },
                ] as const
              ).map((item) => (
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
