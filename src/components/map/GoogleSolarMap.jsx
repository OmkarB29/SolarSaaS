import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { loadGoogleMapsSdk, resetGoogleMapsLoader } from '../../services/googleMapsLoader';
import { useSolarFluxOverlay } from './useSolarFluxOverlay';
import {
  Layers,
  Eye,
  EyeOff,
  RotateCcw,
  AlertTriangle,
  X,
  HelpCircle,
  CheckCircle2,
  Check,
  Undo2,
  Compass,
  ShieldAlert,
  MapPin,
} from 'lucide-react';

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 }; // Bengaluru Default

// Fast Ray-casting point-in-polygon algorithm to clip panels strictly to rooftop perimeter
const isPointInPolygon = (pt, vs) => {
  if (!vs || vs.length < 3) return true;
  const x = pt[0];
  const y = pt[1];
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i][0];
    const yi = vs[i][1];
    const xj = vs[j][0];
    const yj = vs[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
};

export const GoogleSolarMap = ({
  apiKey,
  mapId = 'SOLAR_MAP_CANVAS',
  center = DEFAULT_CENTER,
  zoom = 19,
  bounds = null,
  markerPosition = null,
  markerLabel = 'Selected Rooftop Site',
  showLocationBadge = false,
  polygonCoordinates = [],
  onPolygonChange,
  obstacles = [],
  isDrawingObstacle = false,
  onObstacleComplete,
  onCancelObstacleDrawing,
  onMapClick,
  onBoundsChange,
  isDrawingEnabled = false,
  onCancelDrawing,
  solarPanels = [],
  roofSegmentStats = [],
  panelHeightMeters = 1.879,
  panelWidthMeters = 1.045,
  showSolarPanels = true,
  panelLimit = 100,
  showFluxOverlay: initialFlux = false,
  fluxBounds = null,
  className = 'h-full w-full',
}) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const polygonRef = useRef(null);
  const animatedOutlineRef = useRef(null);
  const outlineAnimFrameRef = useRef(null);
  const obstaclePolygonsRef = useRef([]);
  const drawingPolylineRef = useRef(null);
  const drawingMarkersRef = useRef([]);
  const solarPanelPolygonsRef = useRef([]);

  const [mapInstance, setMapInstance] = useState(null);
  const [isSdkReady, setIsSdkReady] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [authBlockedError, setAuthBlockedError] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [mapType, setMapType] = useState('hybrid');
  const [fluxEnabled, setFluxEnabled] = useState(initialFlux);
  const [runtimeApiKey, setRuntimeApiKey] = useState(
    apiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );
  const [tempApiKeyInput, setTempApiKeyInput] = useState('');

  // Interactive Drawing State (Roof boundary or Obstacle zone corner-by-corner)
  const [activeDrawingPoints, setActiveDrawingPoints] = useState([]);
  const [activeObstaclePoints, setActiveObstaclePoints] = useState([]);

  // Intercept Google Maps auth failure (ApiTargetBlockedMapError, BillingNotEnabledMapError, etc.)
  useEffect(() => {
    const handleAuthFailure = () => {
      console.warn('[GoogleSolarMap] gm_authFailure fired: Google Maps authentication or billing check failed.');
      setAuthBlockedError(true);
      setIsSdkReady(false);
    };

    window.gm_authFailure = handleAuthFailure;

    // Intercept console.error to catch BillingNotEnabledMapError & ApiNotActivatedMapError
    const originalConsoleError = console.error;
    console.error = (...args) => {
      const msg = args.map((a) => (typeof a === 'string' ? a : (a?.message || ''))).join(' ');
      if (
        msg.includes('BillingNotEnabledMapError') ||
        msg.includes('ApiNotActivatedMapError') ||
        msg.includes('ApiTargetBlockedMapError') ||
        msg.includes('DeletedKeyMapError') ||
        msg.includes('InvalidKeyMapError')
      ) {
        console.warn('[GoogleSolarMap] Google Maps restriction/billing error intercepted in console:', msg);
        setAuthBlockedError(true);
        setIsSdkReady(false);
      }
      originalConsoleError.apply(console, args);
    };

    return () => {
      if (window.gm_authFailure === handleAuthFailure) {
        window.gm_authFailure = null;
      }
      console.error = originalConsoleError;
    };
  }, []);

  // 1. Asynchronously load Google Maps JavaScript SDK
  useEffect(() => {
    if (!runtimeApiKey) {
      return;
    }

    let active = true;

    loadGoogleMapsSdk({ apiKey: runtimeApiKey, mapId })
      .then(() => {
        if (active) {
          setLoadError(null);
          setAuthBlockedError(false);
          setIsSdkReady(true);
        }
      })
      .catch((err) => {
        if (active) {
          console.error('[GoogleSolarMap] Loader failed:', err);
          setLoadError(err.message || 'Failed to initialize Google Maps SDK.');
        }
      });

    return () => {
      active = false;
    };
  }, [runtimeApiKey, mapId, retryCount]);

  // 2. Initialize Google Map Instance
  useEffect(() => {
    if (!isSdkReady || authBlockedError || !containerRef.current || mapRef.current) return;

    try {
      const initialCenter = Array.isArray(center)
        ? { lat: center[0], lng: center[1] }
        : center || DEFAULT_CENTER;

      const map = new window.google.maps.Map(containerRef.current, {
        center: initialCenter,
        zoom,
        mapId,
        mapTypeId: window.google.maps.MapTypeId.HYBRID,
        tilt: 0,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        zoomControl: true,
        zoomControlOptions: {
          position: window.google.maps.ControlPosition.RIGHT_BOTTOM,
        },
        scaleControl: true,
        scaleControlOptions: {
          position: window.google.maps.ControlPosition.LEFT_BOTTOM,
        },
      });

      mapRef.current = map;
      setMapInstance(map);

      const idleListener = map.addListener('idle', () => {
        if (onBoundsChange) {
          const b = map.getBounds();
          if (b) {
            const ne = b.getNorthEast();
            const sw = b.getSouthWest();
            onBoundsChange({
              north: ne.lat(),
              east: ne.lng(),
              south: sw.lat(),
              west: sw.lng(),
              zoom: map.getZoom(),
              center: { lat: map.getCenter().lat(), lng: map.getCenter().lng() },
            });
          }
        }
      });

      return () => {
        window.google.maps.event.removeListener(idleListener);
        window.google.maps.event.clearInstanceListeners(map);
        mapRef.current = null;
        setMapInstance(null);
      };
    } catch (initErr) {
      console.warn('[GoogleSolarMap] Map constructor failed:', initErr);
      setAuthBlockedError(true);
    }
  }, [isSdkReady, authBlockedError, mapId]);

  // 3. Map Click Handler (Dispatches between Drawing Mode, Obstacle Mode, and Site Pin Selection)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError) return;

    map.setOptions({
      draggableCursor: isDrawingEnabled || isDrawingObstacle ? 'crosshair' : null,
    });

    const clickListener = map.addListener('click', (e) => {
      if (!e.latLng) return;
      const lat = e.latLng.lat();
      const lng = e.latLng.lng();

      if (isDrawingEnabled) {
        setActiveDrawingPoints((prev) => [...prev, [lat, lng]]);
      } else if (isDrawingObstacle) {
        setActiveObstaclePoints((prev) => [...prev, [lat, lng]]);
      } else if (onMapClick) {
        onMapClick({ lat, lng, latLngBounds: map.getBounds() });
      }
    });

    return () => {
      window.google.maps.event.removeListener(clickListener);
    };
  }, [isDrawingEnabled, isDrawingObstacle, onMapClick, authBlockedError]);

  // 4. Live Polyline & Vertex Badges during Drawing Mode (Boundary or Obstacle)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError || !window.google?.maps) return;

    if (drawingPolylineRef.current) {
      drawingPolylineRef.current.setMap(null);
      drawingPolylineRef.current = null;
    }
    drawingMarkersRef.current.forEach((m) => {
      try {
        m.setMap(null);
      } catch {
        // ignore cleanup error
      }
    });
    drawingMarkersRef.current = [];

    const activeMode = isDrawingEnabled ? 'roof' : isDrawingObstacle ? 'obstacle' : null;
    const points = activeMode === 'roof' ? activeDrawingPoints : activeMode === 'obstacle' ? activeObstaclePoints : [];
    if (!activeMode || points.length === 0) return;

    const path = points.map(([lat, lng]) => ({ lat, lng }));
    if (path.length >= 3) {
      path.push(path[0]);
    }

    const strokeColor = activeMode === 'obstacle' ? '#F43F5E' : '#F5A623';
    const fillBadgeColor = activeMode === 'obstacle' ? '#E11D48' : '#0B1424';

    const polyline = new window.google.maps.Polyline({
      path,
      strokeColor,
      strokeOpacity: 0.95,
      strokeWeight: 3,
      clickable: false,
      map,
      zIndex: 100,
    });
    drawingPolylineRef.current = polyline;

    points.forEach(([lat, lng], idx) => {
      const marker = new window.google.maps.Marker({
        position: { lat, lng },
        map,
        clickable: false,
        label: {
          text: String(idx + 1),
          color: '#FFFFFF',
          fontSize: '11px',
          fontWeight: 'bold',
        },
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: fillBadgeColor,
          fillOpacity: 1,
          strokeColor,
          strokeWeight: 2,
        },
        zIndex: 101,
      });
      drawingMarkersRef.current.push(marker);
    });

    return () => {
      if (drawingPolylineRef.current) {
        drawingPolylineRef.current.setMap(null);
        drawingPolylineRef.current = null;
      }
      drawingMarkersRef.current.forEach((m) => {
        try {
          m.setMap(null);
        } catch {
          // ignore cleanup error
        }
      });
      drawingMarkersRef.current = [];
    };
  }, [isDrawingEnabled, isDrawingObstacle, activeDrawingPoints, activeObstaclePoints, authBlockedError]);

  const handleFinishRooftopOutline = useCallback(() => {
    if (activeDrawingPoints.length < 3) return;
    if (onPolygonChange) {
      onPolygonChange(activeDrawingPoints);
    }
    setActiveDrawingPoints([]);
  }, [activeDrawingPoints, onPolygonChange]);

  const handleUndoPoint = () => {
    if (isDrawingObstacle) {
      setActiveObstaclePoints((prev) => prev.slice(0, -1));
    } else {
      setActiveDrawingPoints((prev) => prev.slice(0, -1));
    }
  };

  const handleCancelDrawing = () => {
    if (isDrawingObstacle) {
      setActiveObstaclePoints([]);
      if (onCancelObstacleDrawing) onCancelObstacleDrawing();
    } else {
      setActiveDrawingPoints([]);
      if (onCancelDrawing) onCancelDrawing();
    }
  };

  const handleFinishObstacle = useCallback(() => {
    if (activeObstaclePoints.length < 3) return;
    if (onObstacleComplete) {
      onObstacleComplete(activeObstaclePoints);
    }
    setActiveObstaclePoints([]);
  }, [activeObstaclePoints, onObstacleComplete]);

  // 5. Camera Sync: Bounds & Center
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError) return;

    try {
      if (bounds && Array.isArray(bounds) && bounds.length === 4) {
        const [south, north, west, east] = bounds;
        const gBounds = new window.google.maps.LatLngBounds(
          new window.google.maps.LatLng(south, west),
          new window.google.maps.LatLng(north, east)
        );
        map.fitBounds(gBounds, 32);
      } else if (center) {
        const targetCenter = Array.isArray(center) ? { lat: center[0], lng: center[1] } : center;
        map.panTo(targetCenter);
      }
    } catch {
      // ignore pan error
    }
  }, [center, bounds, authBlockedError]);

  // 6. Marker Overlay (Target Installation Pin)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError || !markerPosition) {
      if (markerRef.current) {
        try {
          if (markerRef.current.map !== undefined) markerRef.current.map = null;
          if (typeof markerRef.current.setMap === 'function') markerRef.current.setMap(null);
        } catch {
          // ignore cleanup
        }
        markerRef.current = null;
      }
      return;
    }

    const pos = Array.isArray(markerPosition)
      ? { lat: markerPosition[0], lng: markerPosition[1] }
      : markerPosition;

    if (markerRef.current) {
      try {
        if (markerRef.current.map !== undefined) markerRef.current.map = null;
        if (typeof markerRef.current.setMap === 'function') markerRef.current.setMap(null);
      } catch {
        // ignore cleanup
      }
      markerRef.current = null;
    }

    try {
      if (window.google?.maps?.marker?.AdvancedMarkerElement) {
        const markerDom = document.createElement('div');
        markerDom.className = 'flex flex-col items-center group cursor-pointer -translate-y-1/2';
        markerDom.innerHTML = `
          <div class="px-2.5 py-1 mb-1 text-[11px] font-bold text-white bg-[#0B1424]/92 rounded-lg shadow-lg border border-[#F5A623]/60 whitespace-nowrap flex items-center gap-1.5 backdrop-blur-md">
            <span class="w-2 h-2 rounded-full bg-[#10B981]"></span>
            <span>${markerLabel || 'Site'}</span>
          </div>
          <div class="relative flex items-center justify-center">
            <div class="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-tr from-[#F5A623] to-[#FFC857] text-[#0B1424] shadow-lg ring-2 ring-white">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="4"/>
                <path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>
              </svg>
            </div>
          </div>
        `;

        const advancedMarker = new window.google.maps.marker.AdvancedMarkerElement({
          map,
          position: pos,
          title: markerLabel,
          content: markerDom,
        });

        markerRef.current = advancedMarker;
        return;
      }
    } catch (advancedMarkerErr) {
      console.warn('[GoogleSolarMap] AdvancedMarkerElement caught:', advancedMarkerErr);
    }

    try {
      if (window.google?.maps?.Marker) {
        const classicMarker = new window.google.maps.Marker({
          map,
          position: pos,
          title: markerLabel,
        });
        markerRef.current = classicMarker;
      }
    } catch {
      // ignore fallback error
    }

    return () => {
      if (markerRef.current) {
        try {
          if (markerRef.current.map !== undefined) markerRef.current.map = null;
          if (typeof markerRef.current.setMap === 'function') markerRef.current.setMap(null);
        } catch {
          // ignore cleanup
        }
        markerRef.current = null;
      }
    };
  }, [markerPosition, markerLabel, authBlockedError]);

  // 7. Render Committed Rooftop Boundary Polygon with Animated Outline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError || !window.google?.maps) return;

    if (outlineAnimFrameRef.current) {
      cancelAnimationFrame(outlineAnimFrameRef.current);
      outlineAnimFrameRef.current = null;
    }
    if (animatedOutlineRef.current) {
      try {
        animatedOutlineRef.current.setMap(null);
      } catch {
        // ignore cleanup
      }
      animatedOutlineRef.current = null;
    }
    if (polygonRef.current) {
      try {
        polygonRef.current.setMap(null);
      } catch {
        // ignore cleanup
      }
      polygonRef.current = null;
    }

    if (!polygonCoordinates || polygonCoordinates.length < 3) return;

    try {
      const path = polygonCoordinates.map((pt) =>
        Array.isArray(pt) ? { lat: pt[0], lng: pt[1] } : pt
      );

      const polygon = new window.google.maps.Polygon({
        paths: path,
        strokeColor: '#F5A623',
        strokeOpacity: 0.9,
        strokeWeight: 2.5,
        fillColor: '#3B82F6',
        fillOpacity: 0.2,
        editable: false,
        draggable: false,
        clickable: false,
        zIndex: 50,
      });

      polygon.setMap(map);
      polygonRef.current = polygon;

      // Subtle animated luminous perimeter polyline
      const closedPath = [...path, path[0]];
      const lineSymbol = {
        path: 'M 0,-1 0,1',
        strokeOpacity: 0.95,
        strokeColor: '#FFC857',
        strokeWeight: 2.5,
        scale: 3,
      };
      const animatedLine = new window.google.maps.Polyline({
        path: closedPath,
        strokeOpacity: 0,
        clickable: false,
        icons: [
          {
            icon: lineSymbol,
            offset: '0%',
            repeat: '20px',
          },
        ],
        map,
        zIndex: 55,
      });
      animatedOutlineRef.current = animatedLine;

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (!prefersReduced) {
        let offset = 0;
        let lastTime = performance.now();
        const step = (now) => {
          const dt = now - lastTime;
          if (dt >= 55) {
            offset = (offset + dt * 0.015) % 100;
            const icons = animatedLine.get('icons');
            if (icons && icons[0]) {
              icons[0].offset = `${offset.toFixed(1)}%`;
              animatedLine.set('icons', icons);
            }
            lastTime = now;
          }
          outlineAnimFrameRef.current = requestAnimationFrame(step);
        };
        outlineAnimFrameRef.current = requestAnimationFrame(step);
      }

      const polyBounds = new window.google.maps.LatLngBounds();
      path.forEach((coord) => polyBounds.extend(coord));
      map.fitBounds(polyBounds, 40);
    } catch (err) {
      console.warn('[GoogleSolarMap] Polygon draw error:', err);
    }

    return () => {
      if (outlineAnimFrameRef.current) {
        cancelAnimationFrame(outlineAnimFrameRef.current);
        outlineAnimFrameRef.current = null;
      }
      if (animatedOutlineRef.current) {
        try {
          animatedOutlineRef.current.setMap(null);
        } catch {
          // ignore cleanup
        }
        animatedOutlineRef.current = null;
      }
      if (polygonRef.current) {
        try {
          polygonRef.current.setMap(null);
        } catch {
          // ignore cleanup
        }
        polygonRef.current = null;
      }
    };
  }, [polygonCoordinates, authBlockedError]);

  // 7b. Render Obstacle Exclusion Polygons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError || !window.google?.maps) return;

    obstaclePolygonsRef.current.forEach((p) => {
      try {
        p.setMap(null);
      } catch {
        // ignore cleanup
      }
    });
    obstaclePolygonsRef.current = [];

    if (!Array.isArray(obstacles) || obstacles.length === 0) return;

    obstacles.forEach((obs) => {
      if (!Array.isArray(obs) || obs.length < 3) return;
      try {
        const path = obs.map((pt) => (Array.isArray(pt) ? { lat: pt[0], lng: pt[1] } : pt));
        const obsPoly = new window.google.maps.Polygon({
          paths: path,
          strokeColor: '#F43F5E',
          strokeOpacity: 0.95,
          strokeWeight: 2.5,
          fillColor: '#F43F5E',
          fillOpacity: 0.3,
          clickable: false,
          map,
          zIndex: 70,
        });
        obstaclePolygonsRef.current.push(obsPoly);
      } catch {
        // ignore error
      }
    });

    return () => {
      obstaclePolygonsRef.current.forEach((p) => {
        try {
          p.setMap(null);
        } catch {
          // ignore cleanup
        }
      });
      obstaclePolygonsRef.current = [];
    };
  }, [obstacles, authBlockedError]);

  // 8. RENDER ACCURATELY ROTATED & RADIANCE-SORTED SOLAR PANELS ON THE ROOFTOP
  useEffect(() => {
    const map = mapRef.current;
    if (!map || authBlockedError || !window.google?.maps) return;

    solarPanelPolygonsRef.current.forEach((poly) => {
      try {
        poly.setMap(null);
      } catch {
        // ignore cleanup
      }
    });
    solarPanelPolygonsRef.current = [];

    if (!showSolarPanels || !solarPanels || solarPanels.length === 0) return;

    let eligiblePanels = [];
    if (polygonCoordinates && polygonCoordinates.length >= 3) {
      eligiblePanels = solarPanels.filter((panel) => {
        if (!panel.center) return false;
        const pt = [panel.center.latitude, panel.center.longitude];
        if (!isPointInPolygon(pt, polygonCoordinates)) return false;
        if (obstacles?.length) {
          for (const obs of obstacles) {
            if (isPointInPolygon(pt, obs)) return false;
          }
        }
        return true;
      });
    } else {
      eligiblePanels = [];
    }

    eligiblePanels.sort((a, b) => (b.yearlyEnergyDcKwh || 0) - (a.yearlyEnergyDcKwh || 0));

    const panelsToRender = eligiblePanels.slice(0, panelLimit || eligiblePanels.length);
    if (panelsToRender.length === 0) return;

    const maxEnergy = panelsToRender[0]?.yearlyEnergyDcKwh || 720;
    const minEnergy = panelsToRender[panelsToRender.length - 1]?.yearlyEnergyDcKwh || 650;
    const energyRange = Math.max(1, maxEnergy - minEnergy);

    const DEG_TO_RAD = Math.PI / 180;
    const metersPerLat = 111132;
    const pHeight = panelHeightMeters || 1.879;
    const pWidth = panelWidthMeters || 1.045;

    panelsToRender.forEach((panel) => {
      if (!panel.center) return;
      const centerLat = panel.center.latitude;
      const centerLng = panel.center.longitude;

      const segment = roofSegmentStats?.[panel.segmentIndex] || null;
      const azimuthRad = (segment?.azimuthDegrees || 0) * DEG_TO_RAD;

      const isLandscape = panel.orientation === 'LANDSCAPE';
      const halfLength = (isLandscape ? pHeight : pWidth) / 2;
      const halfBreadth = (isLandscape ? pWidth : pHeight) / 2;

      const localCorners = [
        [-halfLength, -halfBreadth],
        [halfLength, -halfBreadth],
        [halfLength, halfBreadth],
        [-halfLength, halfBreadth],
      ];

      const metersPerLng = 111132 * Math.cos(centerLat * DEG_TO_RAD);

      const panelPath = localCorners.map(([u, v]) => {
        const dEast = u * Math.cos(azimuthRad) + v * Math.sin(azimuthRad);
        const dNorth = -u * Math.sin(azimuthRad) + v * Math.cos(azimuthRad);
        return {
          lat: centerLat + dNorth / metersPerLat,
          lng: centerLng + dEast / metersPerLng,
        };
      });

      const energy = panel.yearlyEnergyDcKwh || minEnergy;
      const ratio = Math.max(0, Math.min(1, (energy - minEnergy) / energyRange));

      const fillColor = ratio > 0.65 ? '#1D4ED8' : ratio > 0.35 ? '#2563EB' : '#3B82F6';
      const strokeColor = ratio > 0.65 ? '#F5A623' : '#1E3A8A';
      const strokeWeight = ratio > 0.65 ? 1.2 : 0.8;

      try {
        const panelPoly = new window.google.maps.Polygon({
          paths: panelPath,
          strokeColor,
          strokeWeight,
          fillColor,
          fillOpacity: 0.9,
          clickable: false,
          map,
          zIndex: 80,
        });

        solarPanelPolygonsRef.current.push(panelPoly);
      } catch {
        // ignore error
      }
    });

    return () => {
      solarPanelPolygonsRef.current.forEach((poly) => {
        try {
          poly.setMap(null);
        } catch {
          // ignore cleanup
        }
      });
      solarPanelPolygonsRef.current = [];
    };
  }, [
    solarPanels,
    roofSegmentStats,
    panelHeightMeters,
    panelWidthMeters,
    polygonCoordinates,
    obstacles,
    showSolarPanels,
    panelLimit,
    authBlockedError,
  ]);

  // 9. Solar Flux Heatmap Overlay
  const effectiveFluxBounds = useMemo(() => {
    if (fluxBounds) return fluxBounds;
    if (polygonCoordinates && polygonCoordinates.length >= 3) {
      let south = 90;
      let north = -90;
      let west = 180;
      let east = -180;
      polygonCoordinates.forEach(([lat, lng]) => {
        if (lat < south) south = lat;
        if (lat > north) north = lat;
        if (lng < west) west = lng;
        if (lng > east) east = lng;
      });
      return { south, north, west, east };
    }
    if (bounds && Array.isArray(bounds) && bounds.length === 4) {
      return { south: bounds[0], north: bounds[1], west: bounds[2], east: bounds[3] };
    }
    return null;
  }, [fluxBounds, polygonCoordinates, bounds]);

  useSolarFluxOverlay(authBlockedError ? null : mapInstance, effectiveFluxBounds, fluxEnabled);

  const handleMapTypeSwitch = (type) => {
    setMapType(type);
    if (mapRef.current && window.google?.maps) {
      mapRef.current.setMapTypeId(
        type === 'satellite'
          ? window.google.maps.MapTypeId.SATELLITE
          : type === 'roadmap'
          ? window.google.maps.MapTypeId.ROADMAP
          : window.google.maps.MapTypeId.HYBRID
      );
    }
  };

  const handleRetryGoogleMaps = () => {
    setAuthBlockedError(false);
    setLoadError(null);
    resetGoogleMapsLoader();
    setIsSdkReady(false);
    setRetryCount((c) => c + 1);
  };

  const effectiveLoadError = !runtimeApiKey ? 'MISSING_KEY' : loadError;

  if (effectiveLoadError === 'MISSING_KEY') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#0B1424] p-8 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101E32]/90 p-6 text-center shadow-2xl backdrop-blur-md">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5A623]/20 text-[#FFC857] ring-1 ring-[#F5A623]/30">
            <Layers className="h-7 w-7" />
          </div>
          <h3 className="mb-2 font-display text-xl font-bold tracking-tight text-white">
            Google Maps API Key Required
          </h3>
          <p className="mb-5 text-xs leading-relaxed text-slate-300">
            Enter your Google Cloud API key below or set{' '}
            <code className="rounded bg-[#0B1424] px-1.5 py-0.5 font-mono text-[11px] text-[#FFC857]">
              VITE_GOOGLE_MAPS_API_KEY
            </code>{' '}
            in <code className="text-slate-200">.env</code>.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tempApiKeyInput.trim()) {
                setRuntimeApiKey(tempApiKeyInput.trim());
              }
            }}
            className="flex flex-col gap-3"
          >
            <input
              type="text"
              value={tempApiKeyInput}
              onChange={(e) => setTempApiKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-xl border border-white/15 bg-[#0B1424] px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#F5A623] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30"
            />
            <button
              type="submit"
              disabled={!tempApiKeyInput.trim()}
              className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] py-2.5 text-xs font-bold text-[#0B1424] shadow-md transition-all hover:opacity-95 disabled:opacity-50"
            >
              Initialize Google Satellite Map
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (authBlockedError) {
    return (
      <div className={`relative flex flex-col bg-[#0B1424] ${className} overflow-hidden`}>
        <div className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#F5A623]/30 bg-[#0B1424] px-3.5 py-2 text-xs text-white">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle size={14} className="shrink-0 text-[#FFC857]" />
            <span className="font-display font-bold text-[#FFC857]">Google Maps Authentication Issue</span>
            {showLocationBadge && markerLabel && (
              <span className="hidden truncate text-slate-300 md:inline">• {markerLabel}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowInstructionsModal(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#F5A623]/35 bg-[#F5A623]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FFC857] transition-colors hover:bg-[#F5A623]/25"
            >
              <HelpCircle size={13} />
              <span>How to Enable Google Maps</span>
            </button>
            <button
              type="button"
              onClick={handleRetryGoogleMaps}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-2.5 py-1 text-[11px] font-bold text-[#0B1424] shadow-sm transition-all hover:opacity-95"
            >
              <RotateCcw size={12} />
              <span>Retry Google Maps</span>
            </button>
          </div>
        </div>

        {showInstructionsModal && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#0B1424]/80 p-4 backdrop-blur-sm">
            <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-[#101E32] p-6 text-white shadow-2xl">
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                className="absolute right-4 top-4 text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>

              <div className="mb-2 flex items-center gap-2 font-display text-base font-bold text-[#FFC857]">
                <AlertTriangle size={20} />
                <span>Enable Maps JavaScript API in Google Cloud</span>
              </div>

              <p className="mb-4 text-xs leading-relaxed text-slate-300">
                Your key currently only has <strong>Solar API</strong> checked or requires billing/referrer authorization. To enable the native Google Maps canvas:
              </p>

              <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0B1424] p-3.5 text-xs text-slate-300">
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#FFC857]" />
                  <span>
                    <strong>1. Link Billing Account (Required):</strong> Google Maps JS API requires an active billing account on your Google Cloud project (even with the $200 free monthly credit). Go to{' '}
                    <a
                      href="https://console.cloud.google.com/billing"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#FFC857] underline"
                    >
                      Google Cloud Billing
                    </a>{' '}
                    and link an account.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#FFC857]" />
                  <span>
                    <strong>2. Enable Maps JavaScript API:</strong> Go to <strong>APIs &amp; Services &rarr; Library</strong> and ensure <strong>Maps JavaScript API</strong> is Enabled.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#FFC857]" />
                  <span>
                    <strong>3. Check API Restrictions:</strong> Under <strong>APIs &amp; Services &rarr; Credentials</strong>, edit your key and select both <strong>Maps JavaScript API</strong> and <strong>Solar API</strong> (or choose <em>Don&apos;t restrict key</em>).
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowInstructionsModal(false);
                  handleRetryGoogleMaps();
                }}
                className="mt-5 w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] py-2.5 text-xs font-bold text-[#0B1424] shadow-md transition-all hover:opacity-95"
              >
                I Updated It — Reload Google Maps
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-1 items-center justify-center p-6 text-white">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101E32]/90 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5A623]/15 text-[#FFC857] ring-1 ring-[#F5A623]/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="mb-1.5 font-display text-lg font-bold text-white">
              Google Maps Satellite Unavailable
            </h3>
            <p className="mb-4 text-xs leading-relaxed text-slate-300">
              Google Maps rejected the active API key or billing/referrer configuration. Update your Google Cloud settings or test a different Maps JavaScript API key below.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (tempApiKeyInput.trim()) {
                  setRuntimeApiKey(tempApiKeyInput.trim());
                  handleRetryGoogleMaps();
                }
              }}
              className="flex flex-col gap-2.5"
            >
              <input
                type="text"
                value={tempApiKeyInput}
                onChange={(e) => setTempApiKeyInput(e.target.value)}
                placeholder="Paste alternate Google Maps API key (AIzaSy...)"
                className="w-full rounded-xl border border-white/15 bg-[#0B1424] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#F5A623] focus:outline-none focus:ring-2 focus:ring-[#F5A623]/30"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!tempApiKeyInput.trim()}
                  className="flex-1 cursor-pointer rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] py-2 text-xs font-bold text-[#0B1424] shadow-sm transition-all hover:opacity-95 disabled:opacity-50"
                >
                  Apply Key &amp; Retry
                </button>
                <button
                  type="button"
                  onClick={handleRetryGoogleMaps}
                  className="cursor-pointer rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  Retry
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const activePoints = isDrawingObstacle ? activeObstaclePoints : activeDrawingPoints;

  // Normal Google Maps Canvas Render
  return (
    <div className={`relative ${className} overflow-hidden`}>
      {!isSdkReady && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0B1424]/80 backdrop-blur-sm">
          <div className="flex flex-col items-center space-y-3 text-[#FFC857]">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#F5A623]/40 bg-[#F5A623]/20 shadow-[0_0_24px_rgba(245,166,35,0.3)]">
              <Layers size={18} className="animate-pulse" />
            </span>
            <span className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
              Loading Google Satellite Imagery...
            </span>
          </div>
        </div>
      )}

      {/* Unified Top Map Overlay Bar (Location Badge + Basemap & Solar Layer Controls) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2 sm:inset-x-4 sm:top-4">
        {showLocationBadge ? (
          <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl border border-white/15 bg-[#0B1424]/90 px-3 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-xl sm:max-w-[260px]">
            <MapPin size={14} className="shrink-0 text-[#FFC857]" />
            <span className="truncate">{markerLabel}</span>
          </div>
        ) : (
          <div />
        )}

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 rounded-2xl border border-white/15 bg-[#0B1424]/90 p-1.5 shadow-[0_14px_34px_-12px_rgba(11,20,36,0.65)] backdrop-blur-xl sm:gap-2">
          <button
            type="button"
            onClick={() => setFluxEnabled(!fluxEnabled)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all ${
              fluxEnabled
                ? 'bg-gradient-to-r from-[#F5A623] to-[#FFC857] text-[#0B1424] shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
            title="Toggle Google Solar Flux Overlays"
          >
            {fluxEnabled ? <Eye size={14} /> : <EyeOff size={14} />}
            <span>Solar Flux Overlay</span>
          </button>

          <div className="flex overflow-hidden rounded-xl border border-white/10 bg-[#101E32] text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => handleMapTypeSwitch('hybrid')}
              className={`cursor-pointer px-2.5 py-1.5 transition-colors ${
                mapType === 'hybrid'
                  ? 'bg-[#F5A623] font-bold text-[#0B1424]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Hybrid
            </button>
            <button
              type="button"
              onClick={() => handleMapTypeSwitch('satellite')}
              className={`cursor-pointer px-2.5 py-1.5 transition-colors ${
                mapType === 'satellite'
                  ? 'bg-[#F5A623] font-bold text-[#0B1424]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Satellite
            </button>
            <button
              type="button"
              onClick={() => handleMapTypeSwitch('roadmap')}
              className={`cursor-pointer px-2.5 py-1.5 transition-colors ${
                mapType === 'roadmap'
                  ? 'bg-[#F5A623] font-bold text-[#0B1424]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Roads
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Rooftop / Obstacle Drawing Toolbar Overlay */}
      {(isDrawingEnabled || isDrawingObstacle) && (
        <div className="pointer-events-none absolute inset-x-3 bottom-4 z-40 flex justify-center">
          <div
            className={`animate-popover-in pointer-events-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-xs text-white shadow-[0_20px_50px_-14px_rgba(11,20,36,0.85)] backdrop-blur-xl sm:gap-2 sm:px-3.5 sm:py-2.5 ${
              isDrawingObstacle
                ? 'border-rose-400/50 bg-[#0B1424]/95'
                : 'border-[#F5A623]/55 bg-[#0B1424]/95'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 sm:border-r sm:border-white/15 sm:pr-3">
              {isDrawingObstacle ? (
                <ShieldAlert size={15} className="shrink-0 text-rose-400" />
              ) : (
                <Compass size={15} className="shrink-0 text-[#FFC857]" />
              )}
              <span className={`font-display font-bold ${isDrawingObstacle ? 'text-rose-300' : 'text-[#FFC857]'}`}>
                {isDrawingObstacle ? 'Obstacle Mode:' : 'Rooftop Mode:'}
              </span>
              <span className="text-slate-200 tabular-nums">
                {activePoints.length === 0
                  ? 'Click corners'
                  : `${activePoints.length} pt${activePoints.length > 1 ? 's' : ''}`}
              </span>
            </div>

            <button
              type="button"
              onClick={handleUndoPoint}
              disabled={activePoints.length === 0}
              className="flex cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-white/[0.08] px-2.5 py-1.5 font-medium text-slate-100 transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 size={13} />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={isDrawingObstacle ? handleFinishObstacle : handleFinishRooftopOutline}
              disabled={activePoints.length < 3}
              className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                isDrawingObstacle
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-gradient-to-r from-[#F5A623] to-[#FFC857] text-[#0B1424] hover:opacity-95'
              }`}
            >
              <Check size={14} />
              <span>
                {isDrawingObstacle ? 'Complete Obstacle' : 'Complete Rooftop'} (
                {activePoints.length >= 3 ? 'Ready' : 'Need 3+ pts'})
              </span>
            </button>

            <button
              type="button"
              onClick={handleCancelDrawing}
              className="flex cursor-pointer items-center rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              title="Cancel Drawing"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
};

export default GoogleSolarMap;
