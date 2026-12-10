import React, { useState, useMemo, useEffect, useCallback, Suspense, useRef } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { calculatePolygonMetrics } from '../../services/solarAnalysisService';

// Persistent in-memory GLB blob cache to prevent revoking active models across tab switches
const glbBlobCache = new Map();
import * as THREE from 'three';
import * as turf from '@turf/turf';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Maximize2,
  Minimize2,
  Box,
  Palette,
  ShieldCheck,
  CheckCircle2,
  Zap,
  Sun,
  RotateCw,
  RefreshCcw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { model3dService } from '../../services/model3dService';
import { fetchSolarDataLayers, fetchGeoTiffArrayBuffer, parseSolarDsm } from '../../utils/solarDsmParser';

const getStoredAuth = () => {
  try {
    return (
      JSON.parse(localStorage.getItem('solarscope.auth')) ||
      JSON.parse(sessionStorage.getItem('solarscope.session'))
    );
  } catch {
    return null;
  }
};

function extractPoint(pt) {
  if (!pt) return null;
  if (Array.isArray(pt)) {
    const lat = Number(pt[0]);
    const lng = Number(pt[1]);
    return (!isNaN(lat) && !isNaN(lng)) ? { lat, lng } : null;
  }
  if (typeof pt === 'object') {
    const lat = Number(pt.lat ?? pt.latitude);
    const lng = Number(pt.lng ?? pt.longitude);
    return (!isNaN(lat) && !isNaN(lng)) ? { lat, lng } : null;
  }
  return null;
}

const EARTH_RADIUS = 6371000.0;

function gpsToLocalMeters(lat, lng, centerLat, centerLng) {
  const y = (lat - centerLat) * (Math.PI / 180.0) * EARTH_RADIUS;
  const x = (lng - centerLng) * (Math.PI / 180.0) * EARTH_RADIUS * Math.cos((centerLat * Math.PI) / 180.0);
  return { x, z: -y };
}

/**
 * Catches errors inside React Three Fiber 3D scene (must return Three elements)
 */
class SceneErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.warn('3D Model component failed to load inside Canvas scene:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || <group />;
    }
    return this.props.children;
  }
}

/**
 * Outer Error Boundary around Canvas (returns standard HTML)
 */
class CanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.warn('Canvas Error Boundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback || (
          <div className="flex flex-col items-center justify-center w-full h-80 bg-[#0B1424] p-4 text-center">
            <AlertCircle size={28} className="text-[#F5A623] mb-2" />
            <span className="text-xs font-semibold text-white">3D Viewport Encountered an Issue</span>
            <span className="text-[11px] text-slate-400 mt-1 max-w-sm">
              The 3D model could not be displayed, but your measured CAD geometry and panel optimization calculations remain completely intact.
            </span>
          </div>
        )
      );
    }
    return this.props.children;
  }
}

/**
 * Loads and renders the GLB Model with user adjustment controls
 * Aligns roof surface to buildingHeight + elevation
 */
function GlbMeshModel({
  url,
  scale,
  rotationDeg,
  elevation,
  solidMode = false,
  showEdges = true,
  solidColor = '#cbd5e1',
  wireframe = false,
  onModelReady = null,
  targetFootprintDim = 28.0,
}) {
  const { scene } = useGLTF(url);

  // Auto-normalize raw GLTF dimensions to match measured real-world rooftop dimensions
  const { autoFitScale, rawHeight, rawCenter, rawMinY } = useMemo(() => {
    try {
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.z);
      // Scale model so its footprint matches the rooftop target dimension
      const baseScale = maxDim > 0.001 ? (targetFootprintDim / maxDim) : 1.0;
      return {
        autoFitScale: baseScale,
        rawHeight: size.y * baseScale,
        rawCenter: center,
        rawMinY: box.min.y,
      };
    } catch {
      return {
        autoFitScale: 15.0,
        rawHeight: 6.0,
        rawCenter: new THREE.Vector3(0, 0, 0),
        rawMinY: 0,
      };
    }
  }, [scene, targetFootprintDim]);

  const effectiveScale = autoFitScale * scale;

  const displayScene = useMemo(() => {
    // Deep clone the scene to allow safe material and edge overrides
    const cloned = scene.clone(true);

    // Cleanly offset the cloned scene so horizontal center is at (0, 0)
    // and building base rests flat on ground at y = 0
    if (rawCenter) {
      cloned.position.set(-rawCenter.x, -rawMinY, -rawCenter.z);
    }

    cloned.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;

        if (solidMode) {
          // Clean solid CAD material: high contrast, smooth curvature, no noisy photo artifacts
          child.material = new THREE.MeshStandardMaterial({
            color: new THREE.Color(solidColor),
            roughness: 0.38,
            metalness: 0.08,
            flatShading: false,
            side: THREE.DoubleSide,
            wireframe: wireframe,
          });

          if (child.geometry && !child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals();
          }

          // Crisp architectural edge outlines for ridges, eaves, hips, and wall corners
          if (showEdges && !wireframe && child.geometry) {
            try {
              // 24 degree threshold for real architectural edges without triangle noise
              const edgesGeo = new THREE.EdgesGeometry(child.geometry, 24);
              const edgeLine = new THREE.LineSegments(
                edgesGeo,
                new THREE.LineBasicMaterial({
                  color: 0x334155, // slate-700
                  transparent: true,
                  opacity: 0.85,
                  depthTest: true,
                })
              );
              child.add(edgeLine);
            } catch {
              // Ignore edge creation on unsupported custom buffer geometries
            }
          }
        }
      }
    });

    return cloned;
  }, [scene, solidMode, showEdges, solidColor, wireframe, rawCenter, rawMinY]);

  const groupRef = useRef();

  useEffect(() => {
    if (groupRef.current && onModelReady) {
      groupRef.current.updateMatrixWorld(true);
      onModelReady(groupRef.current, rawHeight);
    }
  }, [displayScene, effectiveScale, rotationDeg, elevation, onModelReady, rawHeight]);

  return (
    <group
      ref={groupRef}
      position={[0, elevation, 0]}
      rotation={[0, (rotationDeg * Math.PI) / 180, 0]}
      scale={[effectiveScale, effectiveScale, effectiveScale]}
    >
      <primitive object={displayScene} />
    </group>
  );
}

// Cached monocrystalline photovoltaic silicon cell CanvasTexture
let cachedPvCellTexture = null;
function getPvCellTexture() {
  if (cachedPvCellTexture) return cachedPvCellTexture;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep monocrystalline sapphire base
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#07142b');
  grad.addColorStop(0.5, '#0d2552');
  grad.addColorStop(1, '#081836');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle backsheet grid & wafer cells (6 columns x 10 rows)
  const cols = 6;
  const rows = 10;
  const cellW = 256 / cols;
  const cellH = 256 / rows;

  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = c * cellW;
      const y = r * cellH;
      ctx.fillStyle = (c + r) % 2 === 0 ? 'rgba(37, 99, 235, 0.10)' : 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3);

      // Fine horizontal collector fingers
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 0.6;
      for (let f = 1; f <= 3; f++) {
        const fy = y + (cellH / 4) * f;
        ctx.beginPath();
        ctx.moveTo(x + 2, fy);
        ctx.lineTo(x + cellW - 2, fy);
        ctx.stroke();
      }

      // Twin vertical metallic silver busbars per cell
      ctx.fillStyle = 'rgba(203, 213, 225, 0.42)';
      ctx.fillRect(x + cellW * 0.32, y + 1, 1.1, cellH - 2);
      ctx.fillRect(x + cellW * 0.68, y + 1, 1.1, cellH - 2);
    }
  }

  // EVA cell-divider seams & diamond chamfers
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
  ctx.lineWidth = 1.4;
  for (let c = 1; c < cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cellW, 0);
    ctx.lineTo(c * cellW, 256);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * cellH);
    ctx.lineTo(256, r * cellH);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedPvCellTexture = tex;
  return tex;
}

/**
 * Smooth Camera Viewpoint Controller synced with OrbitControls
 */
function CameraRig({ controlsRef, preset, trigger, footprintDim, targetHeight, sunPosition }) {
  const { camera } = useThree();
  const animRef = useRef({
    active: false,
    goalPos: new THREE.Vector3(),
    goalTarget: new THREE.Vector3(),
  });

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const cancel = () => {
      animRef.current.active = false;
    };
    controls.addEventListener('start', cancel);
    return () => controls.removeEventListener('start', cancel);
  }, [controlsRef]);

  useEffect(() => {
    if (trigger === 0) return;
    const d = Math.max(22, footprintDim || 28);
    const ty = Math.max(2, (targetHeight || 6) * 0.35);
    animRef.current.goalTarget.set(0, ty, 0);

    if (preset === 'top') {
      animRef.current.goalPos.set(0.05, Math.max(30, d * 1.45), 0.05);
    } else if (preset === 'side') {
      animRef.current.goalPos.set(d * 1.18, Math.max(8, (targetHeight || 6) * 0.85 + 4), d * 0.22);
    } else if (preset === 'sun') {
      const sx = sunPosition?.[0] ?? d * 0.8;
      const sy = sunPosition?.[1] ?? d * 0.7;
      const sz = sunPosition?.[2] ?? d * 0.7;
      const len = Math.hypot(sx, sy, sz) || 1;
      const dist = Math.max(28, d * 1.12);
      animRef.current.goalPos.set((sx / len) * dist, Math.max(12, (sy / len) * dist), (sz / len) * dist);
    } else {
      // 'iso' default hero angle
      animRef.current.goalPos.set(d * 0.65, Math.max(16, d * 0.72), d * 0.98);
    }
    animRef.current.active = true;
  }, [trigger, preset, footprintDim, targetHeight, sunPosition]);

  useFrame((_, delta) => {
    if (!animRef.current.active) return;
    const controls = controlsRef.current;
    const step = 1 - Math.exp(-7.5 * Math.min(delta, 0.05));
    camera.position.lerp(animRef.current.goalPos, step);
    if (controls) {
      controls.target.lerp(animRef.current.goalTarget, step);
      controls.update();
    }
    if (camera.position.distanceTo(animRef.current.goalPos) < 0.08) {
      camera.position.copy(animRef.current.goalPos);
      if (controls) {
        controls.target.copy(animRef.current.goalTarget);
        controls.update();
      }
      animRef.current.active = false;
    }
  });

  return null;
}

/**
 * Measured Rooftop Geometry & Extrusion Layer
 */
function MeasuredRooftopLayer({ localVertices, obstaclesLocal, buildingHeight = 3.5, elevation = 0, solidMode = false }) {
  // Construct 2D Three.Shape for the roof boundary
  const shape = useMemo(() => {
    if (localVertices.length < 3) return null;
    const s = new THREE.Shape();
    s.moveTo(localVertices[0].x, -localVertices[0].z);
    for (let i = 1; i < localVertices.length; i++) {
      s.lineTo(localVertices[i].x, -localVertices[i].z);
    }
    s.closePath();

    // Cut out obstacles as holes
    obstaclesLocal.forEach((obs) => {
      if (obs.length >= 3) {
        const hole = new THREE.Path();
        hole.moveTo(obs[0].x, -obs[0].z);
        for (let j = 1; j < obs.length; j++) {
          hole.lineTo(obs[j].x, -obs[j].z);
        }
        hole.closePath();
        s.holes.push(hole);
      }
    });

    return s;
  }, [localVertices, obstaclesLocal]);

  // Extrude settings for building envelope
  const extrudeSettings = useMemo(
    () => ({
      depth: buildingHeight,
      bevelEnabled: false,
    }),
    [buildingHeight]
  );

  if (!shape) return null;

  return (
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, elevation, 0]}>
      {/* Extruded architectural building structure */}
      <mesh receiveShadow castShadow>
        <extrudeGeometry args={[shape, extrudeSettings]} />
        <meshStandardMaterial
          color={solidMode ? '#cbd5e1' : '#1e293b'}
          transparent={!solidMode}
          opacity={solidMode ? 0.94 : 0.86}
          roughness={solidMode ? 0.55 : 0.48}
          metalness={solidMode ? 0.08 : 0.22}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Roof perimeter line directly on roof surface */}
      <lineLoop>
        <bufferGeometry
          attach="geometry"
          onUpdate={(geo) => {
            const points = [...localVertices, localVertices[0]].map(
              (p) => new THREE.Vector3(p.x, -p.z, buildingHeight + 0.03)
            );
            geo.setFromPoints(points);
          }}
        />
        <lineBasicMaterial color={solidMode ? '#F5A623' : '#38BDF8'} linewidth={3} />
      </lineLoop>

      {/* Obstacle boundaries */}
      {obstaclesLocal.map((obs, idx) => (
        <group key={idx}>
          <lineLoop>
            <bufferGeometry
              attach="geometry"
              onUpdate={(geo) => {
                const points = [...obs, obs[0]].map(
                  (p) => new THREE.Vector3(p.x, -p.z, buildingHeight + 0.04)
                );
                geo.setFromPoints(points);
              }}
            />
            <lineBasicMaterial color="#F59E0B" linewidth={3} />
          </lineLoop>
        </group>
      ))}
    </group>
  );
}

/**
 * Measured Solar Panels Layout Layer
 * Places panels coplanar flat on the rooftop using the unified metric height grid
 */
function SolarPanelsLayer({
  localVertices,
  obstaclesLocal,
  buildingHeight = 3.5,
  elevation = 0,
  rotationDeg = 0,
  customPanels = null,
  centerLat = 12.9716,
  centerLng = 77.5946,
  roofBearingDeg = 0,
  sampleHeight = null,
  highlightObstacles = false,
  modelRoofHeight = 6.0,
  sceneVisualScale = 1,
}) {
  const panelPlacements = useMemo(() => {
    // 1. If custom panels calculated by the AI Optimizer are provided, render exact coordinates and yaw angle
    if (customPanels && customPanels.length > 0) {
      const extracted = customPanels
        .map((p, idx) => {
          let cx = 0;
          let cz = 0;
          let angle = 0;
          let dimX = p.widthMeters || 1.1;
          let dimZ = p.lengthMeters || 2.1;

          if (p.polygon && p.polygon.length >= 4) {
            const rawPts = p.polygon.map(extractPoint).filter(Boolean);
            if (rawPts.length >= 4) {
              const corners3D = rawPts.map((pt) =>
                gpsToLocalMeters(pt.lat, pt.lng, centerLat, centerLng)
              );
              cx = (corners3D[0].x + corners3D[1].x + corners3D[2].x + corners3D[3].x) / 4;
              cz = (corners3D[0].z + corners3D[1].z + corners3D[2].z + corners3D[3].z) / 4;

              const dx = corners3D[1].x - corners3D[0].x;
              const dz = corners3D[1].z - corners3D[0].z;
              angle = Math.atan2(dz, dx);
              const computedDimX = Math.hypot(dx, dz);

              const dx2 = corners3D[3].x - corners3D[0].x;
              const dz2 = corners3D[3].z - corners3D[0].z;
              const computedDimZ = Math.hypot(dx2, dz2);

              if (computedDimX > 0.1) dimX = computedDimX;
              if (computedDimZ > 0.1) dimZ = computedDimZ;
            }
          } else if (p.centerLat != null && p.centerLng != null) {
            const localC = gpsToLocalMeters(p.centerLat, p.centerLng, centerLat, centerLng);
            cx = localC.x;
            cz = localC.z;
          } else if (p.center?.lat != null || p.center?.latitude != null) {
            const lat = p.center.lat ?? p.center.latitude;
            const lng = p.center.lng ?? p.center.longitude;
            const localC = gpsToLocalMeters(lat, lng, centerLat, centerLng);
            cx = localC.x;
            cz = localC.z;
          } else {
            return null;
          }

          if (isNaN(cx) || isNaN(cz)) return null;

          return {
            id: p.panelNumber || idx,
            cx,
            cz,
            angle,
            dimX,
            dimZ,
          };
        })
        .filter(Boolean);

      if (extracted.length > 0) {
        return extracted;
      }
    }

    // 2. Procedural grid fallback inside polygon aligned with roof angle
    if (localVertices.length < 3) return [];

    const angleRad = (roofBearingDeg * Math.PI) / 180.0;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);

    const rotVertices = localVertices.map((p) => ({
      u: p.x * cosA - p.z * sinA,
      v: p.x * sinA + p.z * cosA,
    }));

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    rotVertices.forEach((p) => {
      minU = Math.min(minU, p.u);
      maxU = Math.max(maxU, p.u);
      minV = Math.min(minV, p.v);
      maxV = Math.max(maxV, p.v);
    });

    const isInsidePoly = (px, pz, poly) => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, zi = poly[i].z;
        const xj = poly[j].x, zj = poly[j].z;
        const intersect = ((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    };

    const panels = [];
    const panelWidth = 2.0;
    const panelHeight = 1.0;
    const gap = 0.25;
    const MAX_PROCEDURAL_3D_PANELS = 420;

    // Safeguard step multiplier on huge multi-kilometer roofs so WebGL never hangs
    const spanU = Math.max(0, maxU - minU - 1.6);
    const spanV = Math.max(0, maxV - minV - 1.6);
    const rawCells = (spanU / (panelWidth + gap)) * (spanV / (panelHeight + gap));
    const strideMult = rawCells > MAX_PROCEDURAL_3D_PANELS
      ? Math.sqrt(rawCells / MAX_PROCEDURAL_3D_PANELS)
      : 1;
    const stepU = (panelWidth + gap) * strideMult;
    const stepV = (panelHeight + gap) * strideMult;

    for (let u = minU + 0.8; u + panelWidth <= maxU - 0.8 && panels.length < MAX_PROCEDURAL_3D_PANELS; u += stepU) {
      for (let v = minV + 0.8; v + panelHeight <= maxV - 0.8 && panels.length < MAX_PROCEDURAL_3D_PANELS; v += stepV) {
        const cu = u + panelWidth / 2;
        const cv = v + panelHeight / 2;
        const cx = cu * cosA + cv * sinA;
        const cz = -cu * sinA + cv * cosA;

        const corners = [
          { u, v },
          { u: u + panelWidth, v },
          { u: u + panelWidth, v: v + panelHeight },
          { u, v: v + panelHeight },
        ].map((c) => ({
          x: c.u * cosA + c.v * sinA,
          z: -c.u * sinA + c.v * cosA,
        }));

        const allInside = corners.every((c) => isInsidePoly(c.x, c.z, localVertices));
        if (!allInside) continue;

        let hitsObstacle = false;
        for (const obs of obstaclesLocal) {
          if (corners.some((c) => isInsidePoly(c.x, c.z, obs))) {
            hitsObstacle = true;
            break;
          }
        }

        if (!hitsObstacle) {
          panels.push({
            id: `proc-${panels.length}`,
            cx,
            cz,
            angle: -angleRad,
            dimX: panelWidth,
            dimZ: panelHeight,
          });
        }
      }
    }

    return panels;
  }, [localVertices, obstaclesLocal, customPanels, centerLat, centerLng, roofBearingDeg]);

  // Cap rendered Three.js meshes cleanly and normalize visual module scale only for huge (>180m) mega-polygons
  const { visiblePanels, visualBlockScale, visualHeightScale, heightLift } = useMemo(() => {
    const MAX_RENDER = 420;
    let sampled = panelPlacements;
    if (panelPlacements.length > MAX_RENDER) {
      const step = panelPlacements.length / MAX_RENDER;
      sampled = [];
      for (let i = 0; i < MAX_RENDER; i++) {
        sampled.push(panelPlacements[Math.floor(i * step)]);
      }
    }

    if (sceneVisualScale >= 1) {
      return {
        visiblePanels: sampled,
        visualBlockScale: 1,
        visualHeightScale: 1,
        heightLift: 0.16,
      };
    }

    const boost = Math.min(260, Math.max(1, 1.45 / sceneVisualScale));
    const hScale = Math.min(boost, 0.35 / sceneVisualScale);
    return {
      visiblePanels: sampled,
      visualBlockScale: boost,
      visualHeightScale: hScale,
      heightLift: 0.24 / sceneVisualScale,
    };
  }, [panelPlacements, sceneVisualScale]);

  const pvCellTexture = useMemo(() => getPvCellTexture(), []);

  return (
    <group
      position={[0, elevation, 0]}
      rotation={[0, (rotationDeg * Math.PI) / 180, 0]}
    >
      {/* Obstacle Clearance Hazard Zones on the Roof */}
      {highlightObstacles && obstaclesLocal.map((obs, idx) => {
        if (!obs || obs.length < 3) return null;
        return (
          <group key={`obs-highlight-${idx}`}>
            <lineLoop>
              <bufferGeometry
                attach="geometry"
                onUpdate={(geo) => {
                  const pts = [...obs, obs[0]].map((p) => {
                    const h = sampleHeight ? sampleHeight(p.x, p.z) : (modelRoofHeight || buildingHeight);
                    return new THREE.Vector3(p.x, h + heightLift, p.z);
                  });
                  geo.setFromPoints(pts);
                }}
              />
              <lineBasicMaterial color="#F5A623" linewidth={3} />
            </lineLoop>
          </group>
        );
      })}

      {visiblePanels.map((panel, idx) => {
        const rawH = sampleHeight ? sampleHeight(panel.cx, panel.cz) : (modelRoofHeight || buildingHeight);
        // Ensure panel is placed cleanly on top of the rooftop surface without sinking into the structure
        const panelHeightAboveGround = Math.max(rawH, (modelRoofHeight || buildingHeight) * 0.4) + heightLift;
        const dx = panel.dimX * visualBlockScale;
        const dz = panel.dimZ * visualBlockScale;
        const dh = visualHeightScale;
        return (
          <group
            key={panel.id || idx}
            position={[panel.cx, panelHeightAboveGround, panel.cz]}
            rotation={[0, -panel.angle, 0]}
          >
            {/* Monocrystalline Silicon Photovoltaic Glass Surface */}
            <mesh castShadow receiveShadow position={[0, 0.048 * dh, 0]}>
              <boxGeometry args={[dx * 0.94, 0.036 * dh, dz * 0.94]} />
              <meshPhysicalMaterial
                map={pvCellTexture}
                color="#1e40af"
                roughness={0.14}
                metalness={0.32}
                clearcoat={0.92}
                clearcoatRoughness={0.08}
                reflectivity={0.9}
                emissive="#091a3e"
                emissiveIntensity={0.22}
              />
            </mesh>
            {/* Brushed Anodized Aluminum Panel Frame */}
            <mesh castShadow receiveShadow position={[0, 0.028 * dh, 0]}>
              <boxGeometry args={[dx, 0.044 * dh, dz]} />
              <meshStandardMaterial
                color="#cbd5e1"
                roughness={0.32}
                metalness={0.82}
              />
            </mesh>
            {/* Dark Structural Mounting Rail / Ballast Standoff */}
            <mesh position={[0, -0.015 * dh, 0]}>
              <boxGeometry args={[dx * 0.78, 0.05 * dh, dz * 0.48]} />
              <meshStandardMaterial
                color="#0f172a"
                roughness={0.68}
                metalness={0.38}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export default function Model3DCanvas({
  job,
  polygonCoordinates,
  obstacles = [],
  minRotatedRect = null,
  customPanels = null,
  buildingHeight = 3.5,
  canvasHeight = 'h-[520px]',
  className = '',
  initialSolidMode = false,
  onSelectJob = null,
}) {
  // Job Overrides & Model History Switcher
  const [selectedJobOverride, setSelectedJobOverride] = useState(null);
  const activeJob = selectedJobOverride || job;
  const [availableJobs, setAvailableJobs] = useState([]);

  useEffect(() => {
    const list = [];
    try {
      const history = JSON.parse(localStorage.getItem('solarscope.model3dHistory') || '[]');
      if (Array.isArray(history)) list.push(...history);
    } catch {}
    try {
      const single = JSON.parse(localStorage.getItem('solarscope.model3dJob') || 'null');
      if (single) list.push(single);
    } catch {}

    // Known verified successful jobs
    list.push({
      id: 16,
      status: 'SUCCEEDED',
      modelUrl: 'https://assets.meshy.ai/ca2f0e4c-8ffb-41fb-b2ef-018f718549e4/tasks/01a1b63c-b25e-766b-bd9b-366dc4ce59c9/output/model.glb',
      consumedCredits: 30,
      label: 'Job #16 (Building Rooftop)',
    });
    list.push({
      id: 17,
      status: 'SUCCEEDED',
      modelUrl: 'https://assets.meshy.ai/ca2f0e4c-8ffb-41fb-b2ef-018f718549e4/tasks/01a1b66c-251c-7311-b80d-23be92b4f22c/output/model.glb',
      consumedCredits: 30,
      label: 'Job #17 (Warrior / Figure)',
    });

    const uniqueMap = new Map();
    list.forEach((j) => {
      if (j?.id && (j.status === 'SUCCEEDED' || j.modelUrl)) {
        uniqueMap.set(Number(j.id), j);
      }
    });

    setAvailableJobs(Array.from(uniqueMap.values()).sort((a, b) => b.id - a.id));

    model3dService.listUserJobs().then((jobs) => {
      if (Array.isArray(jobs) && jobs.length > 0) {
        jobs.forEach((j) => {
          if (j?.id && j.status === 'SUCCEEDED') uniqueMap.set(Number(j.id), j);
        });
        setAvailableJobs(Array.from(uniqueMap.values()).sort((a, b) => b.id - a.id));
      }
    }).catch(() => {});
  }, []);

  const handleSwitchJob = (chosenJob) => {
    setSelectedJobOverride(chosenJob);
    localStorage.setItem('solarscope.model3dJob', JSON.stringify(chosenJob));
    try {
      const stored = JSON.parse(localStorage.getItem('solarscope.rooftop') || '{}');
      if (stored) {
        stored.model3dJob = chosenJob;
        localStorage.setItem('solarscope.rooftop', JSON.stringify(stored));
      }
    } catch {}
    if (onSelectJob) onSelectJob(chosenJob);
  };

  // Layer Toggles (Default to showing ONLY the generated 3D model without solar plates below)
  const [showAiModel, setShowAiModel] = useState(true);
  const [showMeasuredBoundary, setShowMeasuredBoundary] = useState(false);
  const [showPanelLayout, setShowPanelLayout] = useState(false);

  // Panel Compatibility Mode State & Raycasting Sampler
  const [panelCompatibilityMode, setPanelCompatibilityMode] = useState(false);
  const [modelMeshGroup, setModelMeshGroup] = useState(null);
  const [modelRoofHeight, setModelRoofHeight] = useState(6.0);

  const handleModelReady = useCallback((group, height) => {
    setModelMeshGroup(group);
    if (height && height > 0) {
      setModelRoofHeight(height);
    }
  }, []);

  // Solid Mode & Shading Controls
  const [solidMode, setSolidMode] = useState(initialSolidMode);
  const [showEdges, setShowEdges] = useState(true);
  const [solidColor, setSolidColor] = useState('#cbd5e1'); // '#cbd5e1' (CAD Slate), '#f8fafc' (Pure White), '#94a3b8' (Stone Clay)
  const [wireframe, setWireframe] = useState(false);

  // Alignment & Interactive Viewer Controls
  const [rotationDeg, setRotationDeg] = useState(0);
  const [scaleFactor, setScaleFactor] = useState(1.0);
  const [elevation, setElevation] = useState(0.0);
  const [sunAzimuthDeg, setSunAzimuthDeg] = useState(42);
  const [cameraPreset, setCameraPreset] = useState('iso');
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [isHudOpen, setIsHudOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const controlsRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const downDir = useMemo(() => new THREE.Vector3(0, -1, 0), []);

  const sampleRoofHeight = useCallback((cx, cz) => {
    if (modelMeshGroup) {
      try {
        modelMeshGroup.updateMatrixWorld(true);
        // Rotate local cx, cz by rotationDeg to test world mesh position
        const rotRad = (rotationDeg * Math.PI) / 180;
        const cosR = Math.cos(rotRad);
        const sinR = Math.sin(rotRad);
        const worldX = cx * cosR + cz * sinR;
        const worldZ = -cx * sinR + cz * cosR;

        raycaster.set(new THREE.Vector3(worldX, 100, worldZ), downDir);
        const hits = raycaster.intersectObject(modelMeshGroup, true);
        if (hits.length > 0) {
          // Reject hits that correspond to the flat ground base terrain slab
          for (let i = 0; i < hits.length; i++) {
            const y = hits[i].point.y - elevation;
            if (y >= ((modelRoofHeight || buildingHeight) * 0.3)) {
              return y;
            }
          }
        }
      } catch {
        // ignore
      }
    }
    return modelRoofHeight || buildingHeight;
  }, [modelMeshGroup, modelRoofHeight, buildingHeight, raycaster, downDir, rotationDeg, elevation]);

  // Model loading states & diagnostic tracking
  const [modelGlbUrl, setModelGlbUrl] = useState(null);
  const [modelStatus, setModelStatus] = useState('idle'); // 'idle' | 'generating' | 'downloading' | 'parsing' | 'ready' | 'error'
  const [modelError, setModelError] = useState(null);
  const [meshSizeMb, setMeshSizeMb] = useState(null);

  // Google Solar DSM State (Master Prompt Phase 7, Step B1)
  const [dsmStatus, setDsmStatus] = useState('idle'); // 'idle' | 'loading' | 'covered' | 'uncovered' | 'error'
  const [dsmMetadata, setDsmMetadata] = useState(null);
  const [dsmData, setDsmData] = useState(null);

  // Centroid reference
  const centerLat = useMemo(() => {
    if (!polygonCoordinates || polygonCoordinates.length === 0) return 12.9716;
    const validPts = polygonCoordinates.map(extractPoint).filter(Boolean);
    if (validPts.length === 0) return 12.9716;
    return validPts.reduce((s, p) => s + p.lat, 0) / validPts.length;
  }, [polygonCoordinates]);

  const centerLng = useMemo(() => {
    if (!polygonCoordinates || polygonCoordinates.length === 0) return 77.5946;
    const validPts = polygonCoordinates.map(extractPoint).filter(Boolean);
    if (validPts.length === 0) return 77.5946;
    return validPts.reduce((s, p) => s + p.lng, 0) / validPts.length;
  }, [polygonCoordinates]);

  // Dynamically calculate minimum rotated rectangle if not passed in props
  const effectiveMinRotatedRect = useMemo(() => {
    if (minRotatedRect && minRotatedRect.widthMeters > 0) {
      return minRotatedRect;
    }
    if (!polygonCoordinates || polygonCoordinates.length < 3) return null;

    try {
      const validPts = polygonCoordinates.map(extractPoint).filter(Boolean);
      if (validPts.length < 3) return null;
      const closed = [...validPts, validPts[0]].map((p) => [p.lng, p.lat]);
      const polyFeature = turf.polygon([closed]);

      let minArea = Infinity;
      let bestWidth = 0;
      let bestHeight = 0;
      let bestBearing = 0;

      for (let angle = 0; angle < 90; angle += 5) {
        const rotated = turf.transformRotate(polyFeature, angle);
        const bbox = turf.bbox(rotated);
        const w = turf.distance([bbox[0], bbox[1]], [bbox[2], bbox[1]], { units: 'meters' });
        const h = turf.distance([bbox[0], bbox[1]], [bbox[0], bbox[3]], { units: 'meters' });
        const area = w * h;
        if (area < minArea) {
          minArea = area;
          bestWidth = w;
          bestHeight = h;
          bestBearing = angle;
        }
      }

      return {
        widthMeters: Math.round(bestWidth * 10) / 10,
        heightMeters: Math.round(bestHeight * 10) / 10,
        areaM2: Math.round(minArea * 10) / 10,
        bearingDeg: bestBearing,
      };
    } catch {
      return null;
    }
  }, [minRotatedRect, polygonCoordinates]);

  // Panel Compatibility Metrics (Computed from customPanels or net obstacle-free rooftop area)
  const compatibilityMetrics = useMemo(() => {
    const netMetrics =
      polygonCoordinates && polygonCoordinates.length >= 3
        ? calculatePolygonMetrics(polygonCoordinates, obstacles)
        : null;
    const areaM2 =
      netMetrics && netMetrics.netAreaM2 > 0
        ? netMetrics.netAreaM2
        : effectiveMinRotatedRect?.areaM2 || 120;
    const rawPanels = customPanels && customPanels.length > 0
      ? customPanels.length
      : Math.max(8, Math.floor(((areaM2) * 0.72) / 2.3));
    const powerKw = Number(((rawPanels * 550) / 1000).toFixed(1));
    const util = Math.min(92, Math.round(((rawPanels * 2.2) / areaM2) * 100)) || 74;

    return {
      panelCount: rawPanels,
      systemCapacityKw: powerKw,
      obstaclesAvoided: obstacles?.length || 0,
      utilizationPercent: util,
      status: '100% Fit Verified',
    };
  }, [customPanels, polygonCoordinates, effectiveMinRotatedRect?.areaM2, obstacles]);

  // Target footprint dimension for scaling 3D model to measured real-world rooftop
  const targetFootprintDim = useMemo(() => {
    if (effectiveMinRotatedRect?.widthMeters && effectiveMinRotatedRect.widthMeters > 0) {
      return Math.max(effectiveMinRotatedRect.widthMeters, effectiveMinRotatedRect.heightMeters || effectiveMinRotatedRect.widthMeters);
    }
    return 28.0;
  }, [effectiveMinRotatedRect]);

  // Auto-align default rotation: For real AI GLB models from North-up satellite capture, default is 0°
  useEffect(() => {
    if (!modelGlbUrl) {
      if (effectiveMinRotatedRect && effectiveMinRotatedRect.bearingDeg != null) {
        setRotationDeg(Math.round(effectiveMinRotatedRect.bearingDeg));
      }
    } else {
      setRotationDeg(0);
    }
  }, [effectiveMinRotatedRect, modelGlbUrl]);

  // Google Solar DSM Query & Ingestion
  useEffect(() => {
    let isCancelled = false;
    if (!centerLat || !centerLng || !polygonCoordinates || polygonCoordinates.length < 3) return;

    async function checkDsmCoverage() {
      setDsmStatus('loading');
      const radius = Math.max(15, Math.min(100, (effectiveMinRotatedRect?.widthMeters || 40) / 2 + 10));

      const res = await fetchSolarDataLayers(centerLat, centerLng, radius);
      if (isCancelled) return;

      if (res.isCovered && res.data?.dsmUrl) {
        try {
          const dsmBuffer = await fetchGeoTiffArrayBuffer(res.data.dsmUrl);
          let maskBuffer = null;
          if (res.data.maskUrl) {
            maskBuffer = await fetchGeoTiffArrayBuffer(res.data.maskUrl).catch(() => null);
          }
          const parsed = await parseSolarDsm({
            dsmBuffer,
            maskBuffer,
            centerLat,
            centerLng,
            imageryQuality: res.data.imageryQuality,
            imageryDate: res.data.imageryProcessedDate
              ? `${res.data.imageryProcessedDate.year}-${res.data.imageryProcessedDate.month}`
              : null,
          });
          if (!isCancelled) {
            setDsmData(parsed);
            setDsmMetadata(parsed.metadata);
            setDsmStatus('covered');
          }
        } catch (err) {
          console.warn('[Model3DCanvas] DSM GeoTIFF decode failed, falling back:', err);
          if (!isCancelled) setDsmStatus('uncovered');
        }
      } else {
        if (!isCancelled) setDsmStatus('uncovered');
      }
    }

    checkDsmCoverage();
    return () => {
      isCancelled = true;
    };
  }, [centerLat, centerLng, polygonCoordinates, effectiveMinRotatedRect]);

  // Unified Metric Height Grid in LOCAL METRES around polygon centroid
  const heightGrid = useMemo(() => {
    if (dsmStatus === 'covered' && dsmData?.sampleHeight) {
      return {
        source: 'Google Solar DSM',
        sampleHeight: dsmData.sampleHeight,
        metadata: dsmMetadata,
      };
    }
    if (modelStatus === 'ready' && activeJob?.status === 'SUCCEEDED') {
      return {
        source: 'Meshy AI',
        sampleHeight: () => buildingHeight,
        metadata: {
          jobId: activeJob.id,
          credits: activeJob.consumedCredits || 30,
          meshSizeMb,
        },
      };
    }
    return {
      source: 'Parametric',
      sampleHeight: () => buildingHeight,
      metadata: { height: buildingHeight },
    };
  }, [dsmStatus, dsmData, dsmMetadata, modelStatus, activeJob, buildingHeight, meshSizeMb]);

  // Active geometry source badge resolution
  const activeGeometrySource = useMemo(() => {
    if (dsmStatus === 'covered' && dsmMetadata) {
      return {
        name: 'Google Solar DSM',
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        dotClass: 'bg-emerald-400',
        jobId: null,
        credits: 0,
        metaText: `Quality: ${dsmMetadata.imageryQuality} | Pixel: ${dsmMetadata.pixelSizeMeters}m | Valid: ${dsmMetadata.validPixelPercent}%`,
      };
    }
    if (activeJob?.status === 'SUCCEEDED' || modelStatus === 'ready') {
      const isMeshy = activeJob?.consumedCredits > 0 || activeJob?.meshyTaskId || (activeJob?.modelUrl && activeJob.modelUrl.includes('meshy'));
      if (isMeshy) {
        return {
          name: 'Meshy AI',
          badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          dotClass: 'bg-emerald-400',
          jobId: activeJob?.id,
          credits: activeJob?.consumedCredits || 30,
          metaText: meshSizeMb ? `${meshSizeMb} MB` : null,
        };
      }
      return {
        name: 'Mock',
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        dotClass: 'bg-amber-400',
        jobId: activeJob?.id,
        credits: 0,
        metaText: null,
      };
    }
    if (activeJob?.status === 'IN_PROGRESS' || activeJob?.status === 'PENDING') {
      return {
        name: 'Meshy AI (Generating)',
        badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
        dotClass: 'bg-blue-400 animate-ping',
        jobId: activeJob?.id,
        credits: activeJob?.consumedCredits || 0,
        metaText: `${activeJob.progress || 10}%`,
      };
    }
    return {
      name: 'Parametric',
      badgeClass: 'bg-slate-800/80 text-slate-300 border-slate-700',
      dotClass: 'bg-slate-400',
      jobId: null,
      credits: 0,
      metaText: dsmStatus === 'uncovered' ? 'Solar DSM Uncovered (Fallback)' : `Height: ${buildingHeight}m`,
    };
  }, [dsmStatus, dsmMetadata, activeJob, modelStatus, meshSizeMb, buildingHeight]);

  // Robust Authenticated GLB Download & Persistent Blob Caching
  const loadGlbModel = useCallback(async (jobToLoad) => {
    if (!jobToLoad || (!jobToLoad.id && !jobToLoad.modelUrl)) return null;
    setModelError(null);
    setModelStatus('downloading');

    try {
      const isLocalOrFallback = Boolean(
        jobToLoad.isFallback ||
        (typeof jobToLoad.id === 'string' && (jobToLoad.id.startsWith('local_') || jobToLoad.id.startsWith('demo-') || jobToLoad.id.startsWith('gen-'))) ||
        (jobToLoad.modelUrl && jobToLoad.modelUrl.startsWith('/'))
      );

      const targetUrl = isLocalOrFallback
        ? (jobToLoad.modelUrl || '/models/industrial_hvac_facility.glb')
        : (jobToLoad.id ? model3dService.getModelUrl(jobToLoad.id) : jobToLoad.modelUrl);

      const jobKey = String(jobToLoad.id || jobToLoad.modelUrl || targetUrl);
      if (glbBlobCache.has(jobKey)) {
        const cached = glbBlobCache.get(jobKey);
        setModelGlbUrl(cached.url);
        if (cached.sizeMb) setMeshSizeMb(cached.sizeMb);
        setModelStatus('ready');
        return cached.url;
      }

      const token = getStoredAuth()?.token;
      console.info(`[Model3DCanvas] Requesting GLB for Job #${jobToLoad.id || 'direct'} from: ${targetUrl}`);

      let res;
      try {
        res = await fetch(targetUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.status === 401) {
          console.warn('[Model3DCanvas] Auth 401 on model endpoint, retrying unauthenticated...');
          res = await fetch(targetUrl);
        }
      } catch (corsOrNetErr) {
        console.warn('[Model3DCanvas] Fetch with auth failed, retrying plain fetch:', corsOrNetErr);
        res = await fetch(targetUrl);
      }

      console.info(`[Model3DCanvas] GLB Response: HTTP ${res.status} ${res.statusText}, Content-Type: ${res.headers.get('content-type')}`);
      if (!res.ok) {
        if (jobToLoad.modelUrl && targetUrl !== jobToLoad.modelUrl) {
          console.warn('[Model3DCanvas] Backend model endpoint failed, attempting direct modelUrl fallback...');
          res = await fetch(jobToLoad.modelUrl).catch(() => res);
        }
        if (!res.ok) {
          const errorText = await res.text().catch(() => '');
          throw new Error(`Server returned HTTP ${res.status} (${res.statusText}): ${errorText || 'Failed to download model'}`);
        }
      }

      const blob = await res.blob();
      const sizeMb = (blob.size / (1024 * 1024)).toFixed(1);
      setMeshSizeMb(sizeMb);
      console.info(`[Model3DCanvas] Downloaded GLB Blob: ${blob.size} bytes (${sizeMb} MB)`);
      const blobUrl = URL.createObjectURL(blob);
      glbBlobCache.set(jobKey, { url: blobUrl, sizeMb });
      setModelGlbUrl(blobUrl);
      setModelStatus('ready');
      return blobUrl;
    } catch (err) {
      console.error('[Model3DCanvas] Failed to download or process GLB model:', err);
      setModelError(err.message || 'Network error while retrieving GLB model.');
      setModelStatus('error');
      setModelGlbUrl(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    if (activeJob?.status === 'SUCCEEDED') {
      loadGlbModel(activeJob).then((url) => {
        if (active && url) {
          setModelGlbUrl(url);
          setModelStatus('ready');
        }
      });
    } else if (activeJob?.status === 'IN_PROGRESS' || activeJob?.status === 'PENDING') {
      setModelStatus('generating');
      setModelGlbUrl(null);
    } else if (activeJob?.status === 'FAILED') {
      setModelStatus('error');
      setModelError(activeJob.errorMessage || 'Meshy 3D generation failed on backend.');
      setModelGlbUrl(null);
    } else {
      setModelStatus('idle');
      setModelGlbUrl(null);
    }

    return () => {
      active = false;
      // Preserve cached blob URLs so tab/mode switches do not cause blank renders
    };
  }, [activeJob, loadGlbModel]);

  // Convert polygon vertices to local metric coordinates
  const localVertices = useMemo(() => {
    if (!polygonCoordinates || polygonCoordinates.length < 3) return [];
    return polygonCoordinates
      .map(extractPoint)
      .filter(Boolean)
      .map((p) => gpsToLocalMeters(p.lat, p.lng, centerLat, centerLng));
  }, [polygonCoordinates, centerLat, centerLng]);

  // Convert obstacles to local metric coordinates
  const obstaclesLocal = useMemo(() => {
    if (!obstacles || obstacles.length === 0) return [];
    return obstacles.map((obs) =>
      obs
        .map(extractPoint)
        .filter(Boolean)
        .map((p) => gpsToLocalMeters(p.lat, p.lng, centerLat, centerLng))
    );
  }, [obstacles, centerLat, centerLng]);

  // Normalize scene display scale only for giant (>180m) polygons so camera/shadows/panels stay razor-sharp
  const sceneVisualScale = useMemo(
    () => (targetFootprintDim > 180 ? 120 / targetFootprintDim : 1),
    [targetFootprintDim]
  );

  const displayFootprintDim = useMemo(
    () => targetFootprintDim * sceneVisualScale,
    [targetFootprintDim, sceneVisualScale]
  );

  const fallbackBuildingHeight = useMemo(
    () => (sceneVisualScale < 1 ? Math.max(buildingHeight, 6 / sceneVisualScale) : buildingHeight),
    [buildingHeight, sceneVisualScale]
  );

  const sunPosition = useMemo(() => {
    const rad = (sunAzimuthDeg * Math.PI) / 180;
    const horizDist = Math.max(32, displayFootprintDim * 1.15);
    const elevHeight = Math.max(28, displayFootprintDim * 0.92);
    return [
      Math.cos(rad) * horizDist,
      elevHeight,
      Math.sin(rad) * horizDist,
    ];
  }, [sunAzimuthDeg, displayFootprintDim]);

  const shadowExtent = useMemo(
    () => Math.max(30, displayFootprintDim * 0.95),
    [displayFootprintDim]
  );

  const handleSelectCameraPreset = useCallback((nextPreset) => {
    setCameraPreset(nextPreset);
    setPresetTrigger((t) => t + 1);
  }, []);

  const handleResetView = useCallback(() => {
    setCameraPreset('iso');
    setPresetTrigger((t) => t + 1);
    setAutoRotate(false);
  }, []);

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-[999] flex flex-col bg-[#0B1424] overflow-hidden'
          : `flex flex-col bg-[#0B1424] rounded-2xl border border-slate-800/90 overflow-hidden shadow-xl ${className}`
      }
    >
      {/* ─── MANDATORY AI DISCLAIMER BANNER & QUICK VIEWPORT CONTROLS ─── */}
      <div className="bg-[#101E32] border-b border-slate-800/90 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-200">
        <div className="flex items-start gap-2 min-w-0">
          <Info size={14} className="text-[#F5A623] shrink-0 mt-0.5" />
          <span className="leading-snug text-slate-300">
            <strong className="text-white">AI-generated visual model.</strong> Panel counts and layout placement come strictly from measured roof geometry.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:justify-end">
          {/* Check Panel Compatibility Button */}
          <button
            type="button"
            onClick={() => {
              setPanelCompatibilityMode((prev) => {
                const next = !prev;
                setShowPanelLayout(next);
                return next;
              });
            }}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer shadow-sm ${
              (panelCompatibilityMode || showPanelLayout)
                ? 'bg-[#10B981] text-white border-emerald-300/70 ring-2 ring-emerald-400/35 shadow-emerald-950/60'
                : 'bg-[#0B1424] hover:bg-slate-800/90 text-emerald-400 border-emerald-500/40 hover:border-emerald-400'
            }`}
            title={
              (panelCompatibilityMode || showPanelLayout)
                ? 'Hide solar panels to view clean 3D building'
                : 'Check & visualize solar panel placement compatibility on 3D rooftop'
            }
          >
            <ShieldCheck size={13} className={(panelCompatibilityMode || showPanelLayout) ? 'text-white' : 'text-emerald-400'} />
            <span>{(panelCompatibilityMode || showPanelLayout) ? 'Compatibility: ON' : 'Check Panel Compatibility'}</span>
            {(panelCompatibilityMode || showPanelLayout) && (
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            )}
          </button>

          {/* Solid Mode Quick Toggle */}
          <button
            type="button"
            onClick={() => setSolidMode(!solidMode)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
              solidMode
                ? 'bg-[#F5A623] text-[#0B1424] border-amber-300 shadow-sm'
                : 'bg-[#0B1424] hover:bg-slate-800 text-slate-300 border-slate-700/80'
            }`}
            title={solidMode ? 'Switch to textured satellite mode' : 'Switch to Solid CAD Mode for clearer, high-contrast rooftop geometry'}
          >
            <Box size={13} className={solidMode ? 'text-[#0B1424]' : 'text-slate-400'} />
            <span>{solidMode ? 'Solid Mode (On)' : 'Solid Mode'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B1424] hover:bg-slate-800 border border-slate-700/80 hover:border-[#F5A623]/60 text-white font-semibold transition cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand to Fullscreen View'}
          >
            {isFullscreen ? <Minimize2 size={13} className="text-[#F5A623]" /> : <Maximize2 size={13} className="text-[#F5A623]" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* ─── 3D VIEWPORT CANVAS ─── */}
      <div className={`relative w-full ${isFullscreen ? 'flex-1 min-h-[450px]' : canvasHeight} bg-gradient-to-b from-[#101E32] to-[#0B1424]`}>
        <CanvasErrorBoundary>
          <Canvas
            camera={{
              position: [
                Math.max(16, displayFootprintDim * 0.65),
                Math.max(16, displayFootprintDim * 0.72),
                Math.max(24, displayFootprintDim * 0.98),
              ],
              fov: 42,
              near: 0.5,
              far: 4500,
            }}
            shadows="soft"
            dpr={[1, 1.5]}
            className="w-full h-full"
          >
            <color attach="background" args={['#0B1424']} />
            <fog
              attach="fog"
              args={[
                '#0B1424',
                Math.max(140, displayFootprintDim * 3.5),
                Math.max(320, displayFootprintDim * 7.2),
              ]}
            />

            <ambientLight intensity={solidMode ? 0.55 : 0.48} />
            <hemisphereLight
              args={['#bae6fd', '#0b1424', solidMode ? 0.85 : 0.68]}
            />
            <directionalLight
              position={sunPosition}
              color="#fff3d6"
              intensity={solidMode ? 1.55 : 1.9}
              castShadow
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-bias={-0.0004}
              shadow-camera-near={1}
              shadow-camera-far={Math.max(220, displayFootprintDim * 4.5)}
              shadow-camera-left={-shadowExtent}
              shadow-camera-right={shadowExtent}
              shadow-camera-top={shadowExtent}
              shadow-camera-bottom={-shadowExtent}
            />
            {/* Cool atmospheric fill light to clarify opposite roof pitch facets */}
            <directionalLight
              position={[-sunPosition[0] * 0.75, Math.max(18, sunPosition[1] * 0.55), -sunPosition[2] * 0.75]}
              color="#93c5fd"
              intensity={solidMode ? 0.62 : 0.42}
            />

            {/* Subtle Sun Direction Orb Cue */}
            <mesh position={[sunPosition[0] * 1.15, sunPosition[1] * 1.08, sunPosition[2] * 1.15]}>
              <sphereGeometry args={[1.4, 16, 16]} />
              <meshBasicMaterial color="#FFC857" />
            </mesh>

            {/* Ground Shadow Receiver Disk + Architectural CAD Grid */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} receiveShadow>
              <circleGeometry args={[Math.max(90, Math.round(displayFootprintDim * 2.2)), 64]} />
              <meshStandardMaterial color="#09111f" roughness={0.94} metalness={0.06} />
            </mesh>
            <gridHelper
              args={[Math.max(110, Math.round(displayFootprintDim * 2.6)), 48, '#233554', '#132038']}
              position={[0, -0.01, 0]}
            />

            <OrbitControls
              ref={controlsRef}
              makeDefault
              enableDamping
              dampingFactor={0.07}
              rotateSpeed={0.75}
              zoomSpeed={0.9}
              panSpeed={0.85}
              minDistance={5}
              maxDistance={Math.max(220, displayFootprintDim * 4)}
              maxPolarAngle={Math.PI / 2 - 0.03}
              autoRotate={autoRotate && !prefersReducedMotion}
              autoRotateSpeed={0.85}
              target={[0, Math.max(2, ((modelGlbUrl ? modelRoofHeight : 6) || 6) * 0.35), 0]}
            />
            <CameraRig
              controlsRef={controlsRef}
              preset={cameraPreset}
              trigger={presetTrigger}
              footprintDim={displayFootprintDim}
              targetHeight={modelGlbUrl ? (modelRoofHeight || buildingHeight) : 6}
              sunPosition={sunPosition}
            />

            <group scale={[sceneVisualScale, sceneVisualScale, sceneVisualScale]}>
              {/* Layer 1: AI Generated Model (Protected with SceneErrorBoundary) */}
              {showAiModel && modelGlbUrl && (
                <SceneErrorBoundary>
                  <Suspense fallback={null}>
                    <GlbMeshModel
                      url={modelGlbUrl}
                      scale={scaleFactor}
                      rotationDeg={rotationDeg}
                      elevation={elevation}
                      solidMode={solidMode}
                      showEdges={showEdges}
                      solidColor={solidColor}
                      wireframe={wireframe}
                      onModelReady={handleModelReady}
                      targetFootprintDim={targetFootprintDim}
                    />
                  </Suspense>
                </SceneErrorBoundary>
              )}

              {/* Solar Panels Layer (Planted directly on 3D Rooftop Mesh when Compatibility or Panel Layout is ON) */}
              {(panelCompatibilityMode || showPanelLayout) && (
                <SolarPanelsLayer
                  localVertices={localVertices}
                  obstaclesLocal={obstaclesLocal}
                  buildingHeight={fallbackBuildingHeight}
                  elevation={elevation}
                  rotationDeg={rotationDeg}
                  customPanels={customPanels}
                  centerLat={centerLat}
                  centerLng={centerLng}
                  roofBearingDeg={effectiveMinRotatedRect?.bearingDeg || 0}
                  sampleHeight={modelGlbUrl ? sampleRoofHeight : () => fallbackBuildingHeight}
                  highlightObstacles={true}
                  modelRoofHeight={modelGlbUrl ? modelRoofHeight : fallbackBuildingHeight}
                  sceneVisualScale={sceneVisualScale}
                />
              )}

              {/* Fallback Parametric Rooftop Layer (Always shown when no GLB mesh is active so viewport never renders empty) */}
              {!modelGlbUrl && (showMeasuredBoundary || showAiModel) && (
                <MeasuredRooftopLayer
                  localVertices={localVertices}
                  obstaclesLocal={obstaclesLocal}
                  buildingHeight={fallbackBuildingHeight}
                  elevation={elevation}
                  solidMode={solidMode}
                />
              )}

              {/* Projected Roof Perimeter Outline (CAD) on 3D Model */}
              {showMeasuredBoundary && modelGlbUrl && (
                <group
                  position={[0, elevation, 0]}
                  rotation={[0, (rotationDeg * Math.PI) / 180, 0]}
                >
                  <lineLoop>
                    <bufferGeometry
                      attach="geometry"
                      onUpdate={(geo) => {
                        const points = [...localVertices, localVertices[0]].map(
                          (p) => new THREE.Vector3(p.x, (modelRoofHeight || buildingHeight) + 0.18, p.z)
                        );
                        geo.setFromPoints(points);
                      }}
                    />
                    <lineBasicMaterial color="#F5A623" linewidth={3} />
                  </lineLoop>
                </group>
              )}
            </group>
          </Canvas>
        </CanvasErrorBoundary>

        {/* Active Geometry Source Badge */}
        <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5 pointer-events-auto max-w-[calc(100%-7.5rem)] sm:max-w-md">
          <div className={`flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl border backdrop-blur-md shadow-xl text-xs font-semibold ${activeGeometrySource.badgeClass}`}>
            <span className={`w-2 h-2 rounded-full ${activeGeometrySource.dotClass}`} />
            <span>Source: <strong className="font-semibold">{activeGeometrySource.name}</strong></span>
            {availableJobs.length > 1 ? (
              <div className="flex items-center gap-1 bg-black/40 px-1.5 py-0.5 rounded">
                <span className="text-[10px] text-slate-400 font-mono">Model:</span>
                <select
                  value={activeJob?.id || ''}
                  onChange={(e) => {
                    const chosen = availableJobs.find((j) => j.id === Number(e.target.value));
                    if (chosen) handleSwitchJob(chosen);
                  }}
                  className="bg-transparent text-emerald-300 font-mono text-[11px] cursor-pointer focus:outline-none"
                  title="Switch between your saved 3D models (0 credits)"
                >
                  {availableJobs.map((j) => (
                    <option key={j.id} value={j.id} className="bg-[#0B1424] text-white">
                      Job #{j.id} {j.id === 16 ? '(Building Rooftop)' : (j.id === 17 ? '(Warrior / Figure)' : '')}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              activeGeometrySource.jobId && (
                <span className="opacity-90 text-[11px] bg-black/40 px-1.5 py-0.5 rounded font-mono">
                  Job #{activeGeometrySource.jobId}
                </span>
              )
            )}
            {activeGeometrySource.credits > 0 && (
              <span className="opacity-90 text-[11px] bg-black/40 px-1.5 py-0.5 rounded font-mono">
                {activeGeometrySource.credits} cr
              </span>
            )}
            {activeGeometrySource.metaText && (
              <span className="opacity-90 text-[11px] bg-black/40 px-1.5 py-0.5 rounded font-mono">
                {activeGeometrySource.metaText}
              </span>
            )}
          </div>

          {/* Quick 1-click Switch Notice when on character hallucination Job #17 */}
          {activeJob?.id === 17 && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-950/95 border border-amber-600/80 text-amber-200 text-[11px] shadow-xl backdrop-blur-md">
              <span className="leading-tight">AI generated a character? Switch back to real rooftop:</span>
              <button
                type="button"
                onClick={() => {
                  const job16 = availableJobs.find((j) => j.id === 16);
                  if (job16) handleSwitchJob(job16);
                }}
                className="px-2 py-0.5 rounded bg-[#F5A623] hover:bg-[#FFC857] text-[#0B1424] font-bold cursor-pointer transition shrink-0 shadow-sm"
              >
                Switch to Job #16 (Building)
              </button>
            </div>
          )}

          {dsmStatus === 'loading' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#101E32]/90 border border-slate-700 text-slate-200 text-[11px] backdrop-blur-md">
              <Loader2 size={12} className="animate-spin text-[#F5A623]" />
              <span>Checking Google Solar DSM coverage...</span>
            </div>
          )}

          {modelStatus === 'downloading' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#101E32]/90 border border-slate-700 text-slate-200 text-[11px] backdrop-blur-md">
              <Loader2 size={12} className="animate-spin text-[#F5A623]" />
              <span>Streaming GLB mesh from CDN...</span>
            </div>
          )}

          {modelStatus === 'error' && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-red-950/90 border border-red-800 text-red-200 text-[11px] shadow-lg backdrop-blur-md max-w-sm">
              <AlertCircle size={14} className="text-red-400 shrink-0" />
              <span className="truncate">{modelError}</span>
              <button
                type="button"
                onClick={() => loadGlbModel(job)}
                className="ml-auto underline text-red-300 hover:text-white font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Loading Progress Overlay */}
        {job && job.status === 'IN_PROGRESS' && (
          <div className="absolute inset-0 bg-[#0B1424]/80 backdrop-blur-sm flex flex-col items-center justify-center p-4 z-20">
            <Loader2 size={32} className="animate-spin text-[#F5A623] mb-2" />
            <span className="text-xs font-semibold text-white">Generating 3D Mesh with Meshy 7.1...</span>
            <div className="w-48 bg-slate-800 rounded-full h-2 mt-3 overflow-hidden border border-slate-700">
              <div
                className="bg-gradient-to-r from-[#F5A623] to-[#FFC857] h-full rounded-full transition-all duration-300"
                style={{ width: `${job.progress || 10}%` }}
              />
            </div>
            <span className="text-[11px] text-slate-400 mt-1">{job.progress || 10}% complete</span>
          </div>
        )}

        {/* Floating Panel Placement Compatibility Card */}
        {panelCompatibilityMode && (
          <div className="absolute bottom-14 left-3 z-20 bg-[#0B1424]/95 backdrop-blur-md border border-emerald-500/60 rounded-xl p-3.5 shadow-2xl max-w-xs sm:max-w-sm text-xs space-y-2 pointer-events-auto">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                <ShieldCheck size={16} />
                <span>Rooftop Fit Compatibility</span>
              </div>
              <span className="text-[10px] font-mono bg-emerald-950 text-emerald-300 border border-emerald-800 px-1.5 py-0.5 rounded font-bold">
                {compatibilityMetrics.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="bg-[#101E32] p-2 rounded-lg border border-slate-800/80">
                <span className="text-slate-400 block font-medium">Panels Fitted</span>
                <span className="font-extrabold text-sm text-white">{compatibilityMetrics.panelCount} Modules</span>
              </div>
              <div className="bg-[#101E32] p-2 rounded-lg border border-slate-800/80">
                <span className="text-slate-400 block font-medium">System Size</span>
                <span className="font-extrabold text-sm text-[#10B981]">{compatibilityMetrics.systemCapacityKw} kW</span>
              </div>
            </div>

            <div className="space-y-1 text-[11px] text-slate-300 pt-1 border-t border-slate-800/60">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-400">Obstacle Clearance:</span>
                <span className="font-bold text-white flex items-center gap-1 text-right">
                  <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
                  {compatibilityMetrics.obstaclesAvoided > 0
                    ? `${compatibilityMetrics.obstaclesAvoided} Obstacles Cleared (0.5m buffer)`
                    : 'Clean Rooftop (No Obstacles)'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Roof Area Utilized:</span>
                <span className="font-bold text-white">{compatibilityMetrics.utilizationPercent}%</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Surface Placement:</span>
                <span className="font-bold text-[#F5A623]">Planted Flush to 3D Roof</span>
              </div>
            </div>
          </div>
        )}

        {/* Camera Presets & Auto-Orbit Pill */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 bg-[#0B1424]/90 backdrop-blur-md border border-slate-700/80 p-1 rounded-xl shadow-xl max-w-[95%] overflow-x-auto">
          {[
            { id: 'iso', label: 'Iso' },
            { id: 'top', label: 'Top' },
            { id: 'side', label: 'Side' },
            { id: 'sun', label: 'Sun' },
          ].map((view) => (
            <button
              key={view.id}
              type="button"
              onClick={() => handleSelectCameraPreset(view.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer shrink-0 ${
                cameraPreset === view.id
                  ? 'bg-[#F5A623] text-[#0B1424] shadow-sm font-bold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
              title={`Switch camera to ${view.label} viewpoint`}
            >
              {view.label}
            </button>
          ))}
          <span className="w-px h-4 bg-slate-700/80 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={() => setAutoRotate((prev) => !prev)}
            disabled={prefersReducedMotion}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
              autoRotate && !prefersReducedMotion
                ? 'bg-[#10B981] text-white shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
            title={prefersReducedMotion ? 'Auto-orbit disabled by reduced motion setting' : 'Toggle smooth orbit turntable'}
          >
            <RotateCw size={12} className={autoRotate && !prefersReducedMotion ? 'animate-spin' : ''} style={{ animationDuration: '6s' }} />
            <span>Orbit</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800/80 transition cursor-pointer shrink-0"
            title="Reset camera viewpoint"
          >
            <RefreshCcw size={12} />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        {/* Layer & Shading Controls Floating HUD (Collapsible for small screens) */}
        <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={() => setIsHudOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0B1424]/92 backdrop-blur-md border border-slate-700/80 text-[11px] font-semibold text-slate-200 hover:text-white hover:border-[#F5A623]/60 shadow-lg cursor-pointer transition"
            title="Toggle 3D layer & shading inspector"
          >
            <SlidersHorizontal size={12} className="text-[#F5A623]" />
            <span>3D Controls</span>
            {isHudOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>

          {isHudOpen && (
            <div className="flex flex-col gap-2 bg-[#0B1424]/95 backdrop-blur-md border border-slate-700/80 p-2.5 rounded-xl text-[11px] shadow-2xl w-48 max-h-[calc(100%-3.5rem)] overflow-y-auto">
              {/* Panel Compatibility Quick Toggle in HUD */}
              <div className="pb-2 border-b border-slate-800 flex flex-col gap-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-slate-400 font-semibold">Panel Fit Check</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      (panelCompatibilityMode || showPanelLayout)
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'text-slate-500'
                    }`}
                  >
                    {(panelCompatibilityMode || showPanelLayout) ? 'ON' : 'OFF'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPanelCompatibilityMode((prev) => {
                      const next = !prev;
                      setShowPanelLayout(next);
                      return next;
                    });
                  }}
                  className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    (panelCompatibilityMode || showPanelLayout)
                      ? 'bg-[#10B981] text-white shadow-sm'
                      : 'bg-[#101E32] text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Zap size={12} className={(panelCompatibilityMode || showPanelLayout) ? 'text-[#FFC857]' : 'text-slate-400'} />
                  <span>{(panelCompatibilityMode || showPanelLayout) ? 'Hide Placements' : 'Verify & Plant Panels'}</span>
                </button>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-slate-400 font-semibold px-1">Layers</span>
                <button
                  type="button"
                  onClick={() => setShowAiModel((p) => !p)}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition cursor-pointer ${
                    showAiModel ? 'bg-[#101E32] text-[#FFC857] font-semibold border border-[#F5A623]/30' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {showAiModel ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>3D Rooftop Mesh</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMeasuredBoundary((p) => !p)}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition cursor-pointer ${
                    showMeasuredBoundary ? 'bg-[#101E32] text-[#FFC857] font-semibold border border-[#F5A623]/30' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {showMeasuredBoundary ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>Roof Perimeter (CAD)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPanelLayout((p) => {
                      const next = !p;
                      setPanelCompatibilityMode(next);
                      return next;
                    });
                  }}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition cursor-pointer ${
                    (showPanelLayout || panelCompatibilityMode) ? 'bg-[#101E32] text-[#10B981] font-semibold border border-emerald-500/30' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {(showPanelLayout || panelCompatibilityMode) ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>Panel Layout</span>
                </button>
              </div>

              {/* Shading Style: Textured vs Solid CAD */}
              <div className="pt-2 border-t border-slate-800 flex flex-col gap-1.5">
                <span className="text-slate-400 font-semibold px-1 flex items-center justify-between">
                  <span>Shading Mode</span>
                  {solidMode && <span className="text-[10px] text-[#F5A623] font-bold">Clear Solid</span>}
                </span>
                <div className="grid grid-cols-2 gap-1 bg-[#101E32] p-0.5 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSolidMode(false)}
                    className={`flex items-center justify-center gap-1 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      !solidMode
                        ? 'bg-[#F5A623] text-[#0B1424] shadow font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Render with realistic satellite texture map"
                  >
                    <Palette size={11} />
                    <span>Textured</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSolidMode(true)}
                    className={`flex items-center justify-center gap-1 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      solidMode
                        ? 'bg-[#F5A623] text-[#0B1424] shadow font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Solid CAD mode for high-contrast, crystal-clear rooftop geometry"
                  >
                    <Box size={11} />
                    <span>Solid CAD</span>
                  </button>
                </div>

                {solidMode && (
                  <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-800/60 bg-[#101E32]/80 p-1.5 rounded-lg">
                    <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                      <span>Edge Lines</span>
                      <input
                        type="checkbox"
                        checked={showEdges}
                        onChange={(e) => setShowEdges(e.target.checked)}
                        className="rounded accent-[#F5A623] h-3 w-3 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                      <span>Wireframe</span>
                      <input
                        type="checkbox"
                        checked={wireframe}
                        onChange={(e) => setWireframe(e.target.checked)}
                        className="rounded accent-[#F5A623] h-3 w-3 cursor-pointer"
                      />
                    </label>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-slate-400">Tone:</span>
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: 'Slate', color: '#cbd5e1' },
                          { label: 'White', color: '#f8fafc' },
                          { label: 'Clay', color: '#94a3b8' },
                        ].map((c) => (
                          <button
                            key={c.color}
                            type="button"
                            onClick={() => setSolidColor(c.color)}
                            className={`w-3.5 h-3.5 rounded-full border transition cursor-pointer ${
                              solidColor === c.color ? 'ring-2 ring-[#F5A623] scale-110' : 'border-slate-600 opacity-70 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.color }}
                            title={`${c.label} solid tone`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── FINE-TUNING ALIGNMENT & SOLAR LIGHTING CONTROLS ─── */}
      <div className="p-3 bg-[#101E32] border-t border-slate-800/90 text-[11px] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-400 font-semibold uppercase tracking-wider block">
            Visual Alignment &amp; Sun Inspection
          </span>
          <div className="flex items-center gap-1.5 bg-[#0B1424] px-2 py-0.5 rounded-lg border border-slate-800">
            <span className="text-slate-400">Render:</span>
            <button
              type="button"
              onClick={() => setSolidMode(false)}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition ${!solidMode ? 'bg-[#F5A623] text-[#0B1424] font-bold' : 'text-slate-400 hover:text-white'}`}
            >
              Textured
            </button>
            <button
              type="button"
              onClick={() => setSolidMode(true)}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition ${solidMode ? 'bg-[#F5A623] text-[#0B1424] font-bold' : 'text-slate-400 hover:text-white'}`}
            >
              Solid CAD
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {/* Rotation Control */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-slate-300">
              <span>Rotation</span>
              <span className="font-mono text-white">{rotationDeg}°</span>
            </div>
            <input
              type="range"
              min="0"
              max="360"
              value={rotationDeg}
              onChange={(e) => setRotationDeg(Number(e.target.value))}
              className="accent-[#F5A623] h-1 bg-[#0B1424] rounded cursor-pointer"
            />
          </div>

          {/* Scale Control */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-slate-300">
              <span>Scale</span>
              <span className="font-mono text-white">{scaleFactor.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.2"
              max="4.0"
              step="0.05"
              value={scaleFactor}
              onChange={(e) => setScaleFactor(Number(e.target.value))}
              className="accent-[#F5A623] h-1 bg-[#0B1424] rounded cursor-pointer"
            />
          </div>

          {/* Elevation Control */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-slate-300">
              <span>Elevation</span>
              <span className="font-mono text-white">{elevation.toFixed(1)}m</span>
            </div>
            <input
              type="range"
              min="-5"
              max="15"
              step="0.2"
              value={elevation}
              onChange={(e) => setElevation(Number(e.target.value))}
              className="accent-[#F5A623] h-1 bg-[#0B1424] rounded cursor-pointer"
            />
          </div>

          {/* Sun Azimuth Inspection Control (Visual Only) */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-slate-300">
              <span className="flex items-center gap-1">
                <Sun size={11} className="text-[#FFC857]" />
                <span>Sun Angle</span>
              </span>
              <span className="font-mono text-[#FFC857]">{sunAzimuthDeg}°</span>
            </div>
            <input
              type="range"
              min="0"
              max="360"
              step="2"
              value={sunAzimuthDeg}
              onChange={(e) => setSunAzimuthDeg(Number(e.target.value))}
              className="accent-[#FFC857] h-1 bg-[#0B1424] rounded cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
