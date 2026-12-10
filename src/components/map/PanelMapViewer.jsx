import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, RotateCcw } from 'lucide-react';
import { loadGoogleMapsSdk, resetGoogleMapsLoader } from '../../services/googleMapsLoader';

const MAX_2D_PANELS = 420;

const toLatLngLiteral = (pt) => {
  if (Array.isArray(pt)) {
    return { lat: Number(pt[0]), lng: Number(pt[1]) };
  }
  return { lat: Number(pt?.lat ?? pt?.latitude), lng: Number(pt?.lng ?? pt?.longitude) };
};

const PanelMapViewer = ({
  center = [18.5204, 73.8567],
  polygonCoordinates = [],
  obstacles = [],
  panels = [],
  activeMode = 'BALANCED',
  panelDimensions = { lengthMeters: 2.1, widthMeters: 1.1, powerWatts: 550 },
}) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const roofPolygonRef = useRef(null);
  const obstaclePolygonsRef = useRef([]);
  const panelPolygonsRef = useRef([]);
  const infoWindowRef = useRef(null);

  const [isSdkReady, setIsSdkReady] = useState(false);
  const [mapError, setMapError] = useState(null);
  const [mapType, setMapType] = useState('hybrid');
  const [retryCount, setRetryCount] = useState(0);

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'SOLAR_MAP_CANVAS';

  const roofCentroid = useMemo(() => {
    const base = toLatLngLiteral(center);
    if (!polygonCoordinates || polygonCoordinates.length === 0) return base;
    let sumLat = 0;
    let sumLng = 0;
    let count = 0;
    polygonCoordinates.forEach((pt) => {
      const ll = toLatLngLiteral(pt);
      if (Number.isFinite(ll.lat) && Number.isFinite(ll.lng)) {
        sumLat += ll.lat;
        sumLng += ll.lng;
        count += 1;
      }
    });
    return count > 0 ? { lat: sumLat / count, lng: sumLng / count } : base;
  }, [polygonCoordinates, center]);

  // Evenly sample representative polygons above MAX_2D_PANELS so giant layouts stay smooth
  const visiblePanels = useMemo(() => {
    if (!panels || panels.length <= MAX_2D_PANELS) return panels || [];
    const step = panels.length / MAX_2D_PANELS;
    const sampled = [];
    for (let i = 0; i < MAX_2D_PANELS; i++) {
      sampled.push(panels[Math.floor(i * step)]);
    }
    return sampled;
  }, [panels]);

  // Listen for Google Maps auth errors
  useEffect(() => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      setMapError('Google Maps authentication or billing error occurred.');
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
    return () => {
      window.gm_authFailure = prevAuthFailure;
    };
  }, []);

  // Initialize Google Maps SDK and map instance
  useEffect(() => {
    let isMounted = true;

    if (!apiKey) {
      setMapError('Missing VITE_GOOGLE_MAPS_API_KEY configuration.');
      return undefined;
    }

    loadGoogleMapsSdk({ apiKey, mapId })
      .then((maps) => {
        if (!isMounted || !containerRef.current) return;

        if (!mapRef.current) {
          const map = new maps.Map(containerRef.current, {
            center: roofCentroid,
            zoom: 20,
            mapTypeId: mapType,
            tilt: 0,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            zoomControl: true,
            rotateControl: false,
          });
          mapRef.current = map;
          infoWindowRef.current = new maps.InfoWindow();
        }

        setMapError(null);
        setIsSdkReady(true);
      })
      .catch((err) => {
        if (isMounted) {
          setMapError(err?.message || 'Unable to load Google Maps.');
        }
      });

    return () => {
      isMounted = false;
    };
  }, [apiKey, mapId, retryCount]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync map type changes
  useEffect(() => {
    if (mapRef.current && window.google?.maps) {
      mapRef.current.setMapTypeId(mapType);
    }
  }, [mapType]);

  // Fit bounds cleanly when rooftop polygon or center changes
  useEffect(() => {
    const map = mapRef.current;
    if (!isSdkReady || !map || !window.google?.maps) return;

    if (polygonCoordinates && polygonCoordinates.length >= 3) {
      const bounds = new window.google.maps.LatLngBounds();
      polygonCoordinates.forEach((pt) => bounds.extend(toLatLngLiteral(pt)));
      map.fitBounds(bounds, 40);
      const listener = window.google.maps.event.addListenerOnce(map, 'idle', () => {
        if (map.getZoom() > 21) map.setZoom(21);
      });
      return () => window.google.maps.event.removeListener(listener);
    }

    map.panTo(roofCentroid);
    return undefined;
  }, [isSdkReady, polygonCoordinates, roofCentroid]);

  // Render rooftop polygon, obstacle exclusions, and placed solar panels on Google Maps
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!isSdkReady || !map || !maps) return;

    const cleanupOverlays = () => {
      if (roofPolygonRef.current) {
        roofPolygonRef.current.setMap(null);
        roofPolygonRef.current = null;
      }
      obstaclePolygonsRef.current.forEach((poly) => poly.setMap(null));
      obstaclePolygonsRef.current = [];
      panelPolygonsRef.current.forEach((poly) => poly.setMap(null));
      panelPolygonsRef.current = [];
      if (infoWindowRef.current) {
        infoWindowRef.current.close();
      }
    };

    cleanupOverlays();

    // 1. Rooftop Boundary
    if (polygonCoordinates && polygonCoordinates.length >= 3) {
      const roofPoly = new maps.Polygon({
        paths: polygonCoordinates.map(toLatLngLiteral),
        strokeColor: '#10b981',
        strokeOpacity: 0.95,
        strokeWeight: 3,
        fillColor: '#f5a623',
        fillOpacity: 0.16,
        zIndex: 10,
        map,
      });

      roofPoly.addListener('click', (event) => {
        if (!infoWindowRef.current) return;
        infoWindowRef.current.setContent(`
          <div style="font-family:Inter,sans-serif;font-size:11px;padding:4px 2px;color:#0B1424;">
            <div style="font-weight:700;margin-bottom:2px;">Rooftop Boundary</div>
            <div style="color:#64748B;">Active SolarScope Polygon</div>
          </div>
        `);
        infoWindowRef.current.setPosition(event.latLng || roofCentroid);
        infoWindowRef.current.open(map);
      });

      roofPolygonRef.current = roofPoly;
    }

    // 2. Obstacle Exclusion Zones
    if (Array.isArray(obstacles) && obstacles.length > 0) {
      obstacles.forEach((obs, idx) => {
        if (!Array.isArray(obs) || obs.length < 3) return;
        const obsPoly = new maps.Polygon({
          paths: obs.map(toLatLngLiteral),
          strokeColor: '#F43F5E',
          strokeOpacity: 0.95,
          strokeWeight: 2.5,
          fillColor: '#F43F5E',
          fillOpacity: 0.3,
          zIndex: 20,
          map,
        });
        obsPoly.addListener('click', (event) => {
          if (!infoWindowRef.current) return;
          infoWindowRef.current.setContent(`
            <div style="font-family:Inter,sans-serif;font-size:11px;padding:4px 2px;color:#0B1424;">
              <div style="font-weight:700;color:#E11D48;">Obstacle Exclusion #${idx + 1}</div>
              <div style="color:#64748B;">0.5m clearance buffer applied</div>
            </div>
          `);
          infoWindowRef.current.setPosition(event.latLng);
          infoWindowRef.current.open(map);
        });
        obstaclePolygonsRef.current.push(obsPoly);
      });
    }

    // 3. Solar Panel Polygons
    visiblePanels.forEach((p, idx) => {
      if (!p?.polygon || p.polygon.length < 4) return;
      const panelPoly = new maps.Polygon({
        paths: p.polygon.map(toLatLngLiteral),
        strokeColor: '#0B1424',
        strokeOpacity: 0.9,
        strokeWeight: 1.2,
        fillColor: '#2563eb',
        fillOpacity: 0.88,
        zIndex: 30,
        map,
      });

      const showPanelInfo = (event) => {
        if (!infoWindowRef.current) return;
        const num = p.panelNumber || idx + 1;
        const orientation = p.orientation || 'PORTRAIT';
        const watts = p.powerWatts || panelDimensions.powerWatts;
        const len = p.lengthMeters ? p.lengthMeters.toFixed(2) : panelDimensions.lengthMeters;
        const wid = p.widthMeters ? p.widthMeters.toFixed(2) : panelDimensions.widthMeters;
        const surf = p.areaM2
          ? p.areaM2.toFixed(2)
          : (panelDimensions.lengthMeters * panelDimensions.widthMeters).toFixed(2);
        const pos =
          event?.latLng ||
          (p.centerLat && p.centerLng ? { lat: p.centerLat, lng: p.centerLng } : toLatLngLiteral(p.polygon[0]));

        infoWindowRef.current.setContent(`
          <div style="font-family:Inter,sans-serif;font-size:11px;padding:4px 2px;min-width:148px;color:#0B1424;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #E2E8F0;padding-bottom:4px;margin-bottom:4px;">
              <strong style="font-weight:700;">Panel #${num}</strong>
              <span style="background:#FEF3C7;color:#92400E;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">${orientation}</span>
            </div>
            <div><strong>Power:</strong> ${watts} W</div>
            <div><strong>Dimensions:</strong> ${len}m × ${wid}m</div>
            <div><strong>Surface:</strong> ${surf} m²</div>
          </div>
        `);
        infoWindowRef.current.setPosition(pos);
        infoWindowRef.current.open(map);
      };

      panelPoly.addListener('mouseover', showPanelInfo);
      panelPoly.addListener('click', showPanelInfo);
      panelPolygonsRef.current.push(panelPoly);
    });

    return cleanupOverlays;
  }, [isSdkReady, polygonCoordinates, obstacles, visiblePanels, panelDimensions, roofCentroid]);

  // Destroy map cleanly on unmount
  useEffect(() => {
    return () => {
      if (roofPolygonRef.current) roofPolygonRef.current.setMap(null);
      obstaclePolygonsRef.current.forEach((p) => p.setMap(null));
      panelPolygonsRef.current.forEach((p) => p.setMap(null));
      if (infoWindowRef.current) infoWindowRef.current.close();
      mapRef.current = null;
    };
  }, []);

  if (mapError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0B1424] p-6 text-center text-white">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F5A623]/20 text-[#FFC857] ring-1 ring-[#F5A623]/30">
          <Layers size={22} />
        </div>
        <h4 className="font-display text-sm font-bold">Google Maps Unavailable</h4>
        <p className="mt-1 max-w-sm text-xs text-slate-300">{mapError}</p>
        <button
          type="button"
          onClick={() => {
            setMapError(null);
            resetGoogleMapsLoader();
            setRetryCount((c) => c + 1);
          }}
          className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] px-4 py-2 text-xs font-bold text-[#0B1424]"
        >
          <RotateCcw size={13} />
          <span>Retry Google Maps</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-200 bg-[#0B1424] shadow-sm">
      {!isSdkReady && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B1424]/80 backdrop-blur-sm">
          <div className="flex flex-col items-center space-y-2.5 text-[#FFC857]">
            <Layers size={20} className="animate-pulse" />
            <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-200">
              Loading Google Satellite Layout...
            </span>
          </div>
        </div>
      )}

      <div ref={containerRef} className="h-full w-full" />

      {/* Top Banner on Map */}
      <div className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-slate-700/80 bg-[#0B1424]/92 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#10B981]" />
        <span>Google Satellite &bull; {activeMode.replace('_', ' ')}</span>
      </div>

      {/* Map Type Toggle */}
      <div className="absolute right-3 top-3 z-20 flex overflow-hidden rounded-xl border border-slate-700/80 bg-[#0B1424]/92 p-1 text-[11px] font-semibold shadow-lg backdrop-blur-md">
        <button
          type="button"
          onClick={() => setMapType('hybrid')}
          className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
            mapType === 'hybrid'
              ? 'bg-[#F5A623] font-bold text-[#0B1424]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Hybrid
        </button>
        <button
          type="button"
          onClick={() => setMapType('satellite')}
          className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
            mapType === 'satellite'
              ? 'bg-[#F5A623] font-bold text-[#0B1424]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Satellite
        </button>
      </div>

      {/* Floating Interactive Map Legend */}
      <div className="absolute bottom-3 left-3 z-20 space-y-1.5 rounded-xl border border-slate-700/80 bg-[#0B1424]/92 px-3.5 py-2.5 text-[11px] font-medium text-slate-200 shadow-xl backdrop-blur-md">
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#FFC857]">Layout Overlay Legend</p>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border-2 border-[#10B981] bg-[#10B981]/25" />
          <span>Rooftop Boundary</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-blue-300/60 bg-blue-600" />
          <span>Solar Panels ({panels.length} placed)</span>
        </div>
        {Array.isArray(obstacles) && obstacles.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-sm border border-rose-400 bg-rose-500/40" />
            <span>Excluded Obstacles ({obstacles.length})</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-sm border border-[#F5A623] bg-[#F5A623]/30" />
          <span>Unused Area &amp; Aisles</span>
        </div>
      </div>
    </div>
  );
};

export default PanelMapViewer;
