import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AirQualitySnapshot } from '../../types/airQuality';

export type PlumeLayer = 'all' | 'pm25' | 'ozone' | 'no2';

interface AtmosphereSceneOptions {
  container: HTMLDivElement;
  getSnapshot: () => AirQualitySnapshot | null;
  getLayer: () => PlumeLayer;
  getWindBoost: () => number;
  onInspectTarget: (label: string) => void;
}

export interface AtmosphereSceneHandle {
  resetCamera: () => void;
  dispose: () => void;
}

interface ParticleState {
  x: number;
  y: number;
  z: number;
  speedOffset: number;
  phase: number;
  kind: 'pm25' | 'ozone' | 'no2';
  scale: number;
}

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

export function createAtmosphereScene({
  container,
  getSnapshot,
  getLayer,
  getWindBoost,
  onInspectTarget,
}: AtmosphereSceneOptions): AtmosphereSceneHandle {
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
  scene.background = new THREE.Color(0x0f172a);
  scene.fog = new THREE.FogExp2(0x0f172a, 0.022);

  const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 180);
  camera.position.set(16, 12, 18);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.minDistance = 8;
  controls.maxDistance = 38;
  controls.target.set(0, 2.5, 0);
  controls.update();

  scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.9));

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

  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(18, 18.5, 0.6, 36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.05 })
  );
  ground.position.y = -0.3;
  ground.receiveShadow = !isSoftware;
  ground.userData.label = 'Urban District Ground Plane';
  scene.add(ground);

  const grid = new THREE.GridHelper(32, 24, 0x334155, 0x1e293b);
  grid.position.y = 0.02;
  scene.add(grid);

  const parkMesh = new THREE.Mesh(
    new THREE.RingGeometry(2.3, 4.4, 32),
    new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9, side: THREE.DoubleSide })
  );
  parkMesh.rotation.x = -Math.PI / 2;
  parkMesh.position.y = 0.03;
  parkMesh.userData.label = 'Clean-Air Vegetative Buffer Ring (Dry Deposition Sink)';
  scene.add(parkMesh);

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

  const shelterCabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), darkMetalMat);
  shelterCabin.position.y = 1.35;
  shelterCabin.castShadow = !isSoftware;
  shelterCabin.userData.label = 'CAMS Reference Analyzer Cabinet (PM2.5 / O₃ / NO₂)';

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 4.4, 12), steelMat);
  mast.position.y = 4.2;
  mast.castShadow = !isSoftware;
  mast.userData.label = '10m Meteorological & Sampling Mast';

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.1, 12, 24), beaconMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 5.4;
  collar.userData.label = 'Live US AQI Optical Status Ring';

  const laserInlet = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.45, 16), steelMat);
  laserInlet.position.y = 6.5;
  laserInlet.userData.label = 'Optical Nephelometer Laser Scattering Inlet';

  const solarPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.06, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.22, metalness: 0.85 })
  );
  solarPanel.position.set(0.95, 3.2, 0);
  solarPanel.rotation.z = -Math.PI / 6;
  solarPanel.userData.label = 'Station Photovoltaic Power Array';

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

  towerGroup.add(basePlinth, shelterCabin, mast, collar, laserInlet, solarPanel, anemometerGroup);
  scene.add(towerGroup);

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

    const cap = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.6, 0.35, b.d * 0.6), darkMetalMat);
    cap.position.set(b.x, b.h + 0.175, b.z);
    scene.add(cap);
  });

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
      onInspectTarget(String(hits[0].object.userData.label));
      renderer.domElement.style.cursor = 'pointer';
    } else {
      renderer.domElement.style.cursor = 'grab';
    }
  };
  renderer.domElement.addEventListener('mousemove', handlePointer);

  const handleResize = () => {
    const w = container.clientWidth || 900;
    const h = container.clientHeight || 540;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', handleResize);

  let rafId = 0;
  let timerId = 0;
  let disposed = false;
  const clock = new THREE.Clock();

  const tick = () => {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    const snap = getSnapshot();
    const activeLayer = getLayer();

    const aqi = snap?.usAqi ?? 45;
    const pm25 = snap?.pollutants.pm2_5 ?? 12;
    const ozone = snap?.pollutants.ozone ?? 45;
    const no2 = snap?.pollutants.nitrogen_dioxide ?? 18;
    const windKmh = (snap?.weather.windSpeed ?? 12) * getWindBoost();
    const windDeg = ((snap?.weather.windDirection ?? 240) * Math.PI) / 180;
    const windVx = Math.cos(windDeg) * (0.4 + windKmh * 0.14);
    const windVz = Math.sin(windDeg) * (0.4 + windKmh * 0.14);

    const aqiHex = getAqiHex(snap?.usAqi ?? null);
    beaconMat.color.setHex(aqiHex);
    beaconMat.emissive.setHex(aqiHex);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = Math.min(0.055, 0.015 + Math.max(0, aqi) / 9000);
    }

    anemometerGroup.rotation.y += dt * (0.6 + windKmh * 0.18);

    const pmDensity = Math.min(1, Math.max(0.15, pm25 / 85));
    const o3Density = Math.min(1, Math.max(0.15, ozone / 160));
    const no2Density = Math.min(1, Math.max(0.15, no2 / 140));

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = particles[i];
      p.x += windVx * p.speedOffset * dt;
      p.z += windVz * p.speedOffset * dt;
      p.y += Math.sin(elapsed * 1.3 + p.phase) * 0.25 * dt;

      if (p.x > 16) p.x = -16;
      if (p.x < -16) p.x = 16;
      if (p.z > 16) p.z = -16;
      if (p.z < -16) p.z = 16;

      const layerVisible = activeLayer === 'all' || activeLayer === p.kind;
      const densityThreshold =
        p.kind === 'pm25' ? pmDensity : p.kind === 'ozone' ? o3Density : no2Density;
      const active = layerVisible && (i % 100) / 100 <= densityThreshold;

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

  return {
    resetCamera: () => {
      camera.position.set(16, 12, 18);
      controls.target.set(0, 2.5, 0);
      controls.update();
    },
    dispose: () => {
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
    },
  };
}
