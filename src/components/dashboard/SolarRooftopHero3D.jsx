import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const PANEL_ROW_Z = [-1.75, -0.1, 1.55];
const PANEL_COL_X = [-2.9, -1.5, -0.1, 1.3, 2.7];
const ROW_COLLECTOR_Z = [-1.42, 0.23, 1.88];
const TRUNK_X = 3.62;
const INVERTER_POS = [4.25, 0.56, 2.05];

// Cloud drift durations strictly in 35-60s range over a wide 36-unit frustum span
const CLOUD_SPAN = 36;
const CLOUD_SPECS = [
  { x0: -13.5, y: 2.75, z: -8.0, duration: 46, scale: 1.1 },
  { x0: -5.2, y: 3.15, z: -9.4, duration: 56, scale: 1.32 },
  { x0: 2.6, y: 2.45, z: -7.2, duration: 40, scale: 0.96 },
  { x0: 10.4, y: 3.0, z: -8.6, duration: 50, scale: 1.18 },
  { x0: -9.0, y: 2.3, z: -6.6, duration: 38, scale: 0.88 },
];

// Seamless loop cycle periods aligned with Phase 2 duration targets
const SUN_CYCLE_SECONDS = 64; // 45-90s
const LIGHT_CYCLE_SECONDS = 26; // 20-35s
const GLINT_CYCLE_SECONDS = 7.4;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

function isWebGLSupported() {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl') ||
          canvas.getContext('webgl2'))
    );
  } catch {
    return false;
  }
}

class CanvasErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function createSolarCellTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Monocrystalline silicon deep cobalt gradient
  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#16437D');
  bg.addColorStop(0.5, '#1D549B');
  bg.addColorStop(1, '#0F2E5C');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Cell wafer grid (6x10)
  const cols = 6;
  const rows = 10;
  const cw = 512 / cols;
  const ch = 512 / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const y = r * ch;

      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(96, 165, 250, 0.22)' : 'rgba(15, 45, 92, 0.22)';
      ctx.fillRect(x + 3, y + 3, cw - 6, ch - 6);

      // Fine silver busbars
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + cw * 0.32, y + 2);
      ctx.lineTo(x + cw * 0.32, y + ch - 2);
      ctx.moveTo(x + cw * 0.68, y + 2);
      ctx.lineTo(x + cw * 0.68, y + ch - 2);
      ctx.stroke();

      // Corner diamond cut marks
      ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }

  // Cell borders
  ctx.strokeStyle = 'rgba(191, 219, 254, 0.52)';
  ctx.lineWidth = 2;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, 512);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * ch);
    ctx.lineTo(512, r * ch);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createRoofDeckTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#152236';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural roof membrane seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createGlintTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(255, 243, 196, 0)');
  grad.addColorStop(0.32, 'rgba(255, 224, 130, 0.34)');
  grad.addColorStop(0.5, 'rgba(255, 251, 235, 0.92)');
  grad.addColorStop(0.68, 'rgba(255, 200, 87, 0.34)');
  grad.addColorStop(1, 'rgba(245, 166, 35, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSunGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255, 251, 235, 0.96)');
  grad.addColorStop(0.2, 'rgba(255, 212, 112, 0.65)');
  grad.addColorStop(0.48, 'rgba(245, 166, 35, 0.24)');
  grad.addColorStop(0.76, 'rgba(245, 166, 35, 0.06)');
  grad.addColorStop(1, 'rgba(11, 20, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSkyGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, '#07111F');
  vGrad.addColorStop(0.48, '#0D1B30');
  vGrad.addColorStop(0.76, '#1E273A');
  vGrad.addColorStop(0.92, '#33241D');
  vGrad.addColorStop(1, '#101E32');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle warm atmospheric horizon glow on the sun side
  const hGlow = ctx.createRadialGradient(375, 175, 10, 375, 175, 210);
  hGlow.addColorStop(0, 'rgba(255, 200, 87, 0.32)');
  hGlow.addColorStop(0.45, 'rgba(245, 166, 35, 0.14)');
  hGlow.addColorStop(1, 'rgba(11, 20, 36, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, 0, 512, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const AtmosphericClouds = () => {
  const groupRefs = useRef([]);
  const materialRefs = useRef([]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    CLOUD_SPECS.forEach((spec, idx) => {
      const node = groupRefs.current[idx];
      if (!node) return;

      const speed = CLOUD_SPAN / spec.duration;
      const halfSpan = CLOUD_SPAN / 2;
      const wrappedX =
        ((((spec.x0 + t * speed + halfSpan) % CLOUD_SPAN) + CLOUD_SPAN) % CLOUD_SPAN) - halfSpan;
      node.position.x = wrappedX;
      node.position.y = spec.y + Math.sin(t * ((Math.PI * 2) / 28) + idx * 1.4) * 0.055;

      // Smooth fade near horizontal bounds so clouds enter/exit invisibly
      const edgeDistance = halfSpan - Math.abs(wrappedX);
      const edgeFade = Math.min(1, Math.max(0, edgeDistance / 4.2));
      const mats = materialRefs.current[idx];
      if (mats) {
        mats.forEach((mat, puffIdx) => {
          if (!mat) return;
          const baseOpacity = puffIdx === 0 ? 0.36 : puffIdx === 1 ? 0.28 : 0.32;
          mat.opacity = baseOpacity * edgeFade;
        });
      }
    });
  });

  return (
    <group>
      {CLOUD_SPECS.map((spec, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={[spec.x0, spec.y, spec.z]}
          scale={spec.scale}
        >
          <mesh position={[0, 0, 0]} scale={[1.45, 0.68, 0.72]}>
            <sphereGeometry args={[0.58, 16, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                if (!materialRefs.current[idx]) materialRefs.current[idx] = [];
                materialRefs.current[idx][0] = el;
              }}
              color="#F1F5F9"
              emissive="#FFC857"
              emissiveIntensity={0.22}
              transparent
              opacity={0.36}
              depthWrite={false}
              roughness={1}
            />
          </mesh>
          <mesh position={[-0.64, -0.07, 0.06]} scale={[1.22, 0.62, 0.68]}>
            <sphereGeometry args={[0.45, 16, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                if (!materialRefs.current[idx]) materialRefs.current[idx] = [];
                materialRefs.current[idx][1] = el;
              }}
              color="#E2E8F0"
              emissive="#F5A623"
              emissiveIntensity={0.18}
              transparent
              opacity={0.28}
              depthWrite={false}
              roughness={1}
            />
          </mesh>
          <mesh position={[0.66, -0.05, -0.04]} scale={[1.28, 0.64, 0.68]}>
            <sphereGeometry args={[0.46, 16, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                if (!materialRefs.current[idx]) materialRefs.current[idx] = [];
                materialRefs.current[idx][2] = el;
              }}
              color="#F8FAFC"
              emissive="#FFC857"
              emissiveIntensity={0.24}
              transparent
              opacity={0.32}
              depthWrite={false}
              roughness={1}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// Lightweight ambient floating solar photons (15-30s seamless cycles)
const AmbientSkyParticles = () => {
  const instancedRef = useRef(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorGold = useMemo(() => new THREE.Color('#FFC857'), []);
  const colorGreen = useMemo(() => new THREE.Color('#10B981'), []);

  const motes = useMemo(() => {
    const items = [];
    for (let i = 0; i < 24; i++) {
      const duration = 16 + (i % 7) * 2; // 16s to 28s
      items.push({
        x0: -4.2 + ((i * 1.37) % 9.2),
        y0: 0.45 + ((i * 0.43) % 2.4),
        z0: -2.6 + ((i * 0.89) % 5.0),
        speed: 1 / duration,
        offset: (i * 0.13) % 1,
        driftX: (i % 2 === 0 ? 1 : -1) * (0.35 + (i % 4) * 0.14),
        driftY: 0.65 + (i % 3) * 0.25,
        isGreen: i % 5 === 0,
      });
    }
    return items;
  }, []);

  useEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    motes.forEach((m, idx) => {
      mesh.setColorAt(idx, m.isGreen ? colorGreen : colorGold);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [colorGold, colorGreen, motes]);

  useFrame(({ clock }) => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();

    motes.forEach((m, idx) => {
      const progress = (t * m.speed + m.offset) % 1;
      const fade = Math.sin(progress * Math.PI);
      const x = m.x0 + Math.sin(progress * Math.PI * 2) * m.driftX;
      const y = m.y0 + progress * m.driftY;
      const z = m.z0 + Math.cos(progress * Math.PI * 2 + idx) * 0.14;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(0.022 * fade + 0.004);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instancedRef} args={[null, null, motes.length]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial transparent opacity={0.78} toneMapped={false} />
    </instancedMesh>
  );
};

// Golden photon particles along panel rows + energy pulses into inverter (4-8s loops)
const SolarEnergyFlow = () => {
  const instancedRef = useRef(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorGold = useMemo(() => new THREE.Color('#FFC857'), []);
  const colorAmber = useMemo(() => new THREE.Color('#F5A623'), []);
  const colorGreen = useMemo(() => new THREE.Color('#10B981'), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  // 36 particles along 3 panel rows (5.2s - 6.2s) + 18 trunk pulses into inverter (4.8s)
  const particles = useMemo(() => {
    const list = [];
    for (let row = 0; row < 3; row++) {
      const rowDuration = 5.4 + row * 0.4; // 5.4s, 5.8s, 6.2s
      for (let i = 0; i < 12; i++) {
        list.push({
          kind: 'row',
          row,
          offset: i / 12 + row * 0.08,
          speed: 1 / rowDuration,
          laneYOffset: i % 2 === 0 ? 0.17 : 0.05,
        });
      }
    }
    const trunkDuration = 4.8; // 4-8s loop
    for (let i = 0; i < 18; i++) {
      list.push({
        kind: 'trunk',
        offset: i / 18,
        speed: 1 / trunkDuration,
      });
    }
    return list;
  }, []);

  useEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    particles.forEach((p, idx) => {
      tempColor.copy(p.kind === 'trunk' ? colorGold : colorAmber);
      mesh.setColorAt(idx, tempColor);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [colorAmber, colorGold, particles, tempColor]);

  useFrame(({ clock }) => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();

    particles.forEach((p, idx) => {
      const progress = (t * p.speed + p.offset) % 1;
      const smoothFade = Math.sin(progress * Math.PI);

      if (p.kind === 'row') {
        const x = -3.45 + progress * (TRUNK_X + 3.45);
        const z = ROW_COLLECTOR_Z[p.row] - 0.14 + Math.sin(progress * Math.PI * 2 + p.row) * 0.035;
        const y = 0.24 + p.laneYOffset * (1 - progress * 0.45);
        const pulseScale = 0.015 + smoothFade * 0.045;

        dummy.position.set(x, y, z);
        dummy.scale.setScalar(pulseScale);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);

        tempColor.copy(colorAmber).lerp(colorGold, smoothFade);
        mesh.setColorAt(idx, tempColor);
      } else {
        let x = TRUNK_X;
        let z = -1.42;
        let y = 0.22;

        if (progress < 0.78) {
          const seg = progress / 0.78;
          z = -1.42 + seg * (INVERTER_POS[2] - -1.42);
        } else {
          const seg = (progress - 0.78) / 0.22;
          x = TRUNK_X + seg * (INVERTER_POS[0] - 0.22 - TRUNK_X);
          z = INVERTER_POS[2];
          y = 0.22 + seg * 0.2;
        }

        const entryFade = progress > 0.9 ? (1 - progress) / 0.1 : 1;
        const startFade = progress < 0.08 ? progress / 0.08 : 1;
        const pulseScale = (0.048 + Math.sin(t * 3 + idx) * 0.01) * entryFade * startFade;

        dummy.position.set(x, y, z);
        dummy.scale.setScalar(Math.max(0.001, pulseScale));
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);

        // Transition smoothly from Solar Gold to Energy Green as pulses enter the inverter
        const greenMix = Math.max(0, (progress - 0.56) / 0.44);
        tempColor.copy(colorGold).lerp(colorGreen, greenMix);
        mesh.setColorAt(idx, tempColor);
      }
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instancedRef} args={[null, null, particles.length]}>
      <sphereGeometry args={[1, 10, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
};

const SolarRooftopScene = () => {
  const sunGroupRef = useRef(null);
  const sunHaloRef = useRef(null);
  const sunLightRef = useRef(null);
  const sunPointRef = useRef(null);
  const hemiLightRef = useRef(null);
  const inverterLedRef = useRef(null);
  const inverterRingRef = useRef(null);
  const glintRefs = useRef([]);

  const solarCellTexture = useMemo(() => createSolarCellTexture(), []);
  const roofDeckTexture = useMemo(() => createRoofDeckTexture(), []);
  const glintTexture = useMemo(() => createGlintTexture(), []);
  const sunGlowTexture = useMemo(() => createSunGlowTexture(), []);
  const skyGradientTexture = useMemo(() => createSkyGradientTexture(), []);

  useEffect(() => {
    return () => {
      solarCellTexture.dispose();
      roofDeckTexture.dispose();
      glintTexture.dispose();
      sunGlowTexture.dispose();
      skyGradientTexture.dispose();
    };
  }, [solarCellTexture, roofDeckTexture, glintTexture, sunGlowTexture, skyGradientTexture]);

  useFrame(({ clock, camera, pointer }) => {
    const t = clock.getElapsedTime();

    // 1. Slowly moving sun (64s seamless cycle)
    const sunPhase = t * ((Math.PI * 2) / SUN_CYCLE_SECONDS);
    const sunX = 1.65 + Math.sin(sunPhase) * 2.4;
    const sunY = 2.25 + Math.cos(sunPhase) * 0.42;
    const sunZ = -7.4;

    if (sunGroupRef.current) {
      sunGroupRef.current.position.set(sunX, sunY, sunZ);
      const coronaPulse = 1 + Math.sin(t * ((Math.PI * 2) / LIGHT_CYCLE_SECONDS)) * 0.045;
      sunGroupRef.current.scale.setScalar(coronaPulse);
    }

    if (sunHaloRef.current) {
      sunHaloRef.current.position.set(sunX, sunY, sunZ - 0.15);
      const haloScale = 5.4 + Math.sin(t * ((Math.PI * 2) / LIGHT_CYCLE_SECONDS)) * 0.4;
      sunHaloRef.current.scale.set(haloScale, haloScale, 1);
    }

    // 2. Gentle sunlight intensity & atmospheric lighting changes (26s seamless loop)
    const lightWave = Math.sin(t * ((Math.PI * 2) / LIGHT_CYCLE_SECONDS));
    if (sunLightRef.current) {
      sunLightRef.current.position.set(sunX * 0.85, sunY + 3.4, 4.8);
      sunLightRef.current.intensity = 2.48 + lightWave * 0.34 + Math.cos(sunPhase) * 0.18;
    }
    if (sunPointRef.current) {
      sunPointRef.current.position.set(sunX * 0.72, sunY + 0.9, -3.6);
      sunPointRef.current.intensity = 1.7 + lightWave * 0.32;
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = 0.98 + lightWave * 0.12;
    }

    // 4. Smooth specular reflections moving across each solar panel row
    glintRefs.current.forEach((glintMesh, rowIdx) => {
      if (!glintMesh) return;
      const cycle = (t / GLINT_CYCLE_SECONDS + rowIdx * 0.28) % 1;
      glintMesh.position.x = -4.1 + cycle * 8.2;
      const edgeFade = Math.sin(cycle * Math.PI);
      glintMesh.material.opacity = edgeFade * 0.34;
    });

    // 6. Inverter Energy Green & Solar Gold indicators synchronized with power flow
    const inverterPulse = Math.sin(t * ((Math.PI * 2) / 4.8));
    if (inverterLedRef.current) {
      inverterLedRef.current.material.emissiveIntensity = 1.25 + inverterPulse * 0.42;
    }
    if (inverterRingRef.current) {
      inverterRingRef.current.material.emissiveIntensity = 1.05 + Math.cos(t * ((Math.PI * 2) / 4.8)) * 0.3;
    }

    // Subtle architectural camera drift + gentle pointer parallax
    const targetCamX = 5.4 + Math.sin(t * ((Math.PI * 2) / 34)) * 0.16 + pointer.x * 0.22;
    const targetCamY = 3.45 + Math.cos(t * ((Math.PI * 2) / 38)) * 0.06 + pointer.y * 0.12;
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, 0.03);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, 0.03);
    camera.lookAt(-0.85, 0.78, 0.15);
  });

  return (
    <>
      <fog attach="fog" args={['#0E1A2D', 15, 36]} />

      {/* Atmospheric Sky Backdrop Plane */}
      <mesh position={[-1.5, 3.2, -13.5]} rotation={[0, -0.32, 0]}>
        <planeGeometry args={[48, 18]} />
        <meshBasicMaterial map={skyGradientTexture} fog={false} depthWrite={false} />
      </mesh>

      {/* Ambient & Sky Fill */}
      <ambientLight intensity={0.88} color="#CBD5E1" />
      <hemisphereLight ref={hemiLightRef} args={['#FFD67A', '#132238', 0.98]} />

      {/* Primary Moving Solar Directional Light with Soft Shadows */}
      <directionalLight
        ref={sunLightRef}
        position={[3.5, 5.8, 4.8]}
        intensity={2.5}
        color="#FFE6B0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-radius={3}
        shadow-camera-near={1}
        shadow-camera-far={24}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
      />

      {/* Warm Horizon Backlight Rim */}
      <pointLight
        ref={sunPointRef}
        position={[2.0, 3.0, -3.5]}
        intensity={1.7}
        distance={22}
        color="#F5A623"
      />

      {/* Glowing Golden Sun & Volumetric Corona Sprite */}
      <sprite ref={sunHaloRef} position={[1.65, 2.67, -7.55]} scale={[5.4, 5.4, 1]}>
        <spriteMaterial
          map={sunGlowTexture}
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          fog={false}
          toneMapped={false}
        />
      </sprite>
      <group ref={sunGroupRef} position={[1.65, 2.67, -7.4]}>
        <mesh>
          <sphereGeometry args={[0.58, 24, 18]} />
          <meshBasicMaterial color="#FFFBEB" fog={false} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.98, 24, 18]} />
          <meshBasicMaterial color="#FFC857" transparent opacity={0.32} fog={false} toneMapped={false} />
        </mesh>
      </group>

      {/* Drifting Clouds */}
      <AtmosphericClouds />

      {/* Subtle Floating Ambient Solar Particles */}
      <AmbientSkyParticles />

      {/* Rooftop Deck & Architectural Parapets */}
      <group position={[0.25, 0, 0.15]}>
        {/* Main rooftop slab */}
        <mesh position={[0, 0, 0]} receiveShadow>
          <boxGeometry args={[10.4, 0.28, 6.2]} />
          <meshStandardMaterial map={roofDeckTexture} roughness={0.82} metalness={0.12} />
        </mesh>

        {/* Architectural parapet border */}
        <mesh position={[0, 0.22, -3.02]} castShadow receiveShadow>
          <boxGeometry args={[10.52, 0.2, 0.18]} />
          <meshStandardMaterial color="#1E2F4A" roughness={0.55} metalness={0.35} />
        </mesh>
        <mesh position={[0, 0.22, 3.02]} castShadow receiveShadow>
          <boxGeometry args={[10.52, 0.2, 0.18]} />
          <meshStandardMaterial color="#1E2F4A" roughness={0.55} metalness={0.35} />
        </mesh>
        <mesh position={[-5.18, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.18, 0.2, 6.18]} />
          <meshStandardMaterial color="#1E2F4A" roughness={0.55} metalness={0.35} />
        </mesh>
        <mesh position={[5.18, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.18, 0.2, 6.18]} />
          <meshStandardMaterial color="#253858" roughness={0.5} metalness={0.4} />
        </mesh>

        {/* Subtle warm horizon accent rim along front parapet */}
        <mesh position={[0, 0.33, 3.02]}>
          <boxGeometry args={[10.4, 0.025, 0.06]} />
          <meshStandardMaterial
            color="#F5A623"
            emissive="#F5A623"
            emissiveIntensity={0.45}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* Photovoltaic Solar Panel Rows (3 rows x 5 panels) */}
      {PANEL_ROW_Z.map((rowZ, rowIdx) => (
        <group key={rowIdx}>
          {/* Longitudinal Steel Mounting Rails */}
          <mesh position={[-0.1, 0.22, rowZ - 0.18]} castShadow>
            <boxGeometry args={[7.2, 0.05, 0.05]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[-0.1, 0.22, rowZ + 0.18]} castShadow>
            <boxGeometry args={[7.2, 0.05, 0.05]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
          </mesh>

          {/* Moving Reflective Specular Sweep Layer per Row */}
          <group position={[-0.1, 0.46, rowZ]} rotation={[0.42, 0, 0]}>
            <mesh
              ref={(el) => {
                glintRefs.current[rowIdx] = el;
              }}
              position={[-3, 0.052, 0]}
              rotation={[-Math.PI / 2, 0, 0.14]}
            >
              <planeGeometry args={[1.65, 0.96]} />
              <meshBasicMaterial
                map={glintTexture}
                color="#FFF8E1"
                transparent
                opacity={0.28}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>

          {PANEL_COL_X.map((colX, colIdx) => (
            <group key={`${rowIdx}-${colIdx}`} position={[colX, 0.46, rowZ]}>
              {/* Support Struts */}
              <mesh position={[0, -0.18, -0.24]} castShadow>
                <boxGeometry args={[0.06, 0.34, 0.06]} />
                <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
              </mesh>
              <mesh position={[0, -0.24, 0.24]} castShadow>
                <boxGeometry args={[0.06, 0.22, 0.06]} />
                <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
              </mesh>

              {/* Tilted Panel Assembly */}
              <group rotation={[0.42, 0, 0]}>
                {/* Anodized Aluminum Frame */}
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[1.28, 0.055, 1.04]} />
                  <meshStandardMaterial color="#64748B" metalness={0.82} roughness={0.26} />
                </mesh>

                {/* Glossy Reflective Photovoltaic Glass Face */}
                <mesh position={[0, 0.032, 0]} receiveShadow>
                  <boxGeometry args={[1.21, 0.015, 0.97]} />
                  <meshPhysicalMaterial
                    map={solarCellTexture}
                    emissive="#102C56"
                    emissiveIntensity={0.42}
                    metalness={0.35}
                    roughness={0.1}
                    clearcoat={1.0}
                    clearcoatRoughness={0.05}
                    reflectivity={0.96}
                  />
                </mesh>
              </group>
            </group>
          ))}

          {/* Row DC Collector Conduit Rail + Luminous Power Trace */}
          <mesh position={[0.1, 0.17, ROW_COLLECTOR_Z[rowIdx] - 0.14]} receiveShadow>
            <boxGeometry args={[7.15, 0.035, 0.045]} />
            <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0.1, 0.192, ROW_COLLECTOR_Z[rowIdx] - 0.14]}>
            <boxGeometry args={[7.05, 0.012, 0.018]} />
            <meshStandardMaterial
              color="#F5A623"
              emissive="#F5A623"
              emissiveIntensity={0.42}
              roughness={0.3}
            />
          </mesh>
        </group>
      ))}

      {/* Main Conduit Trunk Running to Modern Inverter */}
      <mesh position={[TRUNK_X, 0.17, 0.3]} receiveShadow>
        <boxGeometry args={[0.06, 0.04, 3.55]} />
        <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.28} />
      </mesh>
      <mesh position={[TRUNK_X, 0.194, 0.3]}>
        <boxGeometry args={[0.02, 0.012, 3.48]} />
        <meshStandardMaterial
          color="#FFC857"
          emissive="#F5A623"
          emissiveIntensity={0.48}
          roughness={0.25}
        />
      </mesh>
      <mesh position={[3.9, 0.22, INVERTER_POS[2]]} receiveShadow>
        <boxGeometry args={[0.56, 0.045, 0.06]} />
        <meshStandardMaterial
          color="#10B981"
          emissive="#10B981"
          emissiveIntensity={0.45}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>

      {/* Modern Solar Inverter Unit */}
      <group position={INVERTER_POS} rotation={[0, -0.35, 0]}>
        {/* Mounting plinth */}
        <mesh position={[0, -0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.88, 0.12, 0.56]} />
          <meshStandardMaterial color="#1E293B" roughness={0.6} metalness={0.3} />
        </mesh>
        {/* Main brushed white/silver enclosure */}
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.74, 0.84, 0.4]} />
          <meshStandardMaterial color="#F1F5F9" metalness={0.28} roughness={0.25} />
        </mesh>
        {/* Side cooling fins */}
        <mesh position={[-0.39, 0.08, 0]} castShadow>
          <boxGeometry args={[0.05, 0.74, 0.34]} />
          <meshStandardMaterial color="#64748B" metalness={0.75} roughness={0.35} />
        </mesh>
        {/* Midnight Navy front telemetry glass faceplate */}
        <mesh position={[0, 0.12, 0.205]}>
          <boxGeometry args={[0.54, 0.54, 0.02]} />
          <meshStandardMaterial color="#0B1424" metalness={0.5} roughness={0.18} />
        </mesh>
        {/* Glowing Energy Green Telemetry Status Bar */}
        <mesh ref={inverterLedRef} position={[0, 0.23, 0.22]}>
          <boxGeometry args={[0.38, 0.055, 0.015]} />
          <meshStandardMaterial
            color="#10B981"
            emissive="#10B981"
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>
        {/* Solar Gold Power Ring Indicator */}
        <mesh ref={inverterRingRef} position={[0, 0.02, 0.22]}>
          <torusGeometry args={[0.1, 0.022, 12, 24]} />
          <meshStandardMaterial
            color="#F5A623"
            emissive="#FFC857"
            emissiveIntensity={1.1}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Flowing Golden Energy Particles & Conduit Pulses */}
      <SolarEnergyFlow />
    </>
  );
};

const StaticSolarRooftopFallback = () => (
  <svg
    viewBox="0 0 1200 360"
    preserveAspectRatio="xMidYMid slice"
    className="h-full w-full"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="staticHeroSky" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#0B1424" />
        <stop offset="55%" stopColor="#101E32" />
        <stop offset="100%" stopColor="#261F1E" />
      </linearGradient>
      <radialGradient id="staticSunGlow" cx="78%" cy="28%" r="42%">
        <stop offset="0%" stopColor="#FFF7DB" stopOpacity="0.95" />
        <stop offset="22%" stopColor="#FFC857" stopOpacity="0.55" />
        <stop offset="55%" stopColor="#F5A623" stopOpacity="0.14" />
        <stop offset="100%" stopColor="#0B1424" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="staticPanelFill" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#1D4476" />
        <stop offset="100%" stopColor="#0A1E3A" />
      </linearGradient>
    </defs>
    <rect width="1200" height="360" fill="url(#staticHeroSky)" />
    <rect width="1200" height="360" fill="url(#staticSunGlow)" />
    <circle cx="936" cy="100" r="38" fill="#FFE08A" />
    {/* Soft clouds */}
    <g fill="#E2E8F0" opacity="0.22">
      <ellipse cx="640" cy="86" rx="68" ry="18" />
      <ellipse cx="1060" cy="74" rx="54" ry="15" />
    </g>
    {/* Rooftop deck */}
    <polygon
      points="440,360 560,210 1160,210 1200,360"
      fill="#132238"
      stroke="#253858"
      strokeWidth="2"
    />
    {/* Perspective solar panel rows */}
    {[0, 1, 2].map((row) => {
      const y = 216 + row * 40;
      const offset = row * 18;
      return [0, 1, 2, 3].map((col) => {
        const x = 570 - offset + col * 112;
        return (
          <polygon
            key={`${row}-${col}`}
            points={`${x},${y} ${x + 92},${y} ${x + 76},${y + 28} ${x - 16},${y + 28}`}
            fill="url(#staticPanelFill)"
            stroke="#F5A623"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
        );
      });
    })}
    {/* Inverter */}
    <rect x="1055" y="232" width="44" height="58" rx="6" fill="#E2E8F0" />
    <rect x="1063" y="242" width="28" height="24" rx="3" fill="#0B1424" />
    <rect x="1067" y="248" width="20" height="4" rx="2" fill="#10B981" />
    <line x1="995" y1="274" x2="1055" y2="274" stroke="#10B981" strokeWidth="3" />
  </svg>
);

const SolarRooftopHero3D = () => {
  const containerRef = useRef(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const [webglReady] = useState(() => isWebGLSupported());
  const [isVisibleInViewport, setIsVisibleInViewport] = useState(true);
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  // Pause 3D render loop when scrolled offscreen or browser tab is hidden
  useEffect(() => {
    const node = containerRef.current;
    let observer = null;

    if (node && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsVisibleInViewport(entry.isIntersecting);
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(node);
    }

    const handleVisibilityChange = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const shouldAnimate = !prefersReducedMotion && isVisibleInViewport && isPageVisible;

  const fallbackElement = (
    <div className="absolute inset-0">
      <StaticSolarRooftopFallback />
    </div>
  );

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 78% 24%, rgba(245, 166, 35, 0.24) 0%, rgba(255, 200, 87, 0.08) 28%, transparent 56%), linear-gradient(125deg, #0B1424 0%, #101E32 58%, #1D2538 100%)',
      }}
      aria-hidden="true"
    >
      {/* Slow atmospheric ambient sky glow (28s seamless cycle) */}
      <div
        className="animate-hero-sky-glow pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 76% 24%, rgba(255, 200, 87, 0.22) 0%, rgba(245, 166, 35, 0.08) 34%, transparent 62%)',
        }}
      />

      {prefersReducedMotion || !webglReady ? (
        fallbackElement
      ) : (
        <CanvasErrorBoundary fallback={fallbackElement}>
          <div className="pointer-events-auto absolute inset-0">
            <Canvas
              frameloop={shouldAnimate ? 'always' : 'never'}
              shadows="soft"
              dpr={[1, 1.5]}
              camera={{ position: [5.4, 3.45, 7.6], fov: 37, near: 0.1, far: 100 }}
              gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
            >
              <SolarRooftopScene />
            </Canvas>
          </div>
        </CanvasErrorBoundary>
      )}

      {/* Left readability gradient scrim so hero text & Generate Report button always stay crisp */}
      <div
        className="pointer-events-none absolute inset-0 bg-[#0B1424]/45 sm:bg-transparent"
        style={{
          background:
            'linear-gradient(96deg, rgba(11, 20, 36, 0.92) 0%, rgba(11, 20, 36, 0.72) 38%, rgba(11, 20, 36, 0.16) 66%, rgba(11, 20, 36, 0.06) 100%), linear-gradient(180deg, rgba(11, 20, 36, 0.18) 0%, transparent 35%, rgba(11, 20, 36, 0.28) 100%)',
        }}
      />
    </div>
  );
};

export default SolarRooftopHero3D;
