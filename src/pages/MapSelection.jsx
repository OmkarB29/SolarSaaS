import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Compass,
  Layers,
  Sun,
  ArrowRight,
  Trash2,
  Zap,
  Cpu,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import AnalysisResults from '../components/map/AnalysisResults';
import GoogleSolarMap from '../components/map/GoogleSolarMap';
import SearchLocation from '../components/map/SearchLocation';
import { analysisApiService } from '../services/analysisApiService';
import { geocodingService } from '../services/geocodingService';
import { weatherApiService } from '../services/weatherApiService';
import { googleSolarService } from '../services/googleSolarService';
import {
  applyWeatherAdjustment,
  calculatePolygonMetrics,
  calculateRooftopArea,
  estimateSolarAnalysis,
} from '../services/solarAnalysisService';
import { isPointInPolygon } from '../utils/geoUtils';
import { useLanguage } from '../context/LanguageContext';

const DEFAULT_POSITION = [12.9716, 77.5946];

const getStoredRooftop = () => {
  try {
    return JSON.parse(localStorage.getItem('solarscope.rooftop'));
  } catch {
    return null;
  }
};

const MapSelection = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();

  const storedRooftop = useMemo(() => getStoredRooftop(), []);
  const initialPosition = useMemo(() => {
    if (storedRooftop?.latitude && storedRooftop?.longitude) {
      return [storedRooftop.latitude, storedRooftop.longitude];
    }
    return DEFAULT_POSITION;
  }, [storedRooftop]);
  const initialLabel =
    storedRooftop?.address || storedRooftop?.location || storedRooftop?.locationName || 'Bengaluru, Karnataka';
  const initialPolygon =
    Array.isArray(storedRooftop?.polygonCoordinates) && storedRooftop.polygonCoordinates.length >= 3
      ? storedRooftop.polygonCoordinates
      : [];
  const initialObstacles = Array.isArray(storedRooftop?.obstacles) ? storedRooftop.obstacles : [];
  const initialArea =
    initialPolygon.length >= 3
      ? calculatePolygonMetrics(initialPolygon, initialObstacles).areaM2
      : storedRooftop?.roofArea || storedRooftop?.area || 0;

  const hasUserSelectedLocation = useRef(Boolean(storedRooftop?.latitude));
  const savedAnalysisIdRef = useRef(storedRooftop?.analysisId || null);
  const inFlightSaveRef = useRef(null);
  const weatherDebounceRef = useRef(null);
  const solarDebounceRef = useRef(null);

  const [query, setQuery] = useState(storedRooftop?.address || 'Bengaluru');
  const [center, setCenter] = useState(initialPosition);
  const [locationBounds, setLocationBounds] = useState(null);
  const [markerPosition, setMarkerPosition] = useState(initialPosition);
  const [markerLabel, setMarkerLabel] = useState(initialLabel);
  const [polygonCoordinates, setPolygonCoordinates] = useState(initialPolygon);
  const [obstacles, setObstacles] = useState(initialObstacles);
  const [area, setArea] = useState(initialArea);
  const [analysisResults, setAnalysisResults] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isDrawingObstacle, setIsDrawingObstacle] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isSavingAnalysis, setIsSavingAnalysis] = useState(false);
  const [weatherData, setWeatherData] = useState(null);
  const [googleSolarData, setGoogleSolarData] = useState(storedRooftop?.googleSolarData || null);
  const [isLoadingSolarData, setIsLoadingSolarData] = useState(false);
  const [showSolarPanels, setShowSolarPanels] = useState(true);
  const [panelCountSlider, setPanelCountSlider] = useState(50);
  const [error, setError] = useState('');
  const [saveFeedback, setSaveFeedback] = useState(null);

  const persistStoredObstacles = useCallback(
    (nextObstacles, coordinates = polygonCoordinates) => {
      const nextMetrics = calculatePolygonMetrics(coordinates, nextObstacles);
      const nextArea = coordinates.length >= 3 ? nextMetrics.areaM2 : 0;

      if (coordinates.length >= 3) {
        setArea(nextArea);
      }

      try {
        const existing = getStoredRooftop();
        if (existing) {
          localStorage.setItem(
            'solarscope.rooftop',
            JSON.stringify({
              ...existing,
              polygonCoordinates: coordinates,
              obstacles: nextObstacles,
              obstacleBufferMeters: 0.5,
              ...(nextArea > 0 || coordinates.length >= 3
                ? {
                    roofArea: nextArea,
                    area: nextArea,
                    grossArea: nextMetrics.grossAreaM2,
                    obstacleArea: nextMetrics.obstacleAreaM2,
                  }
                : {}),
            })
          );
        }

        if (coordinates.length >= 3) {
          const baseResults = estimateSolarAnalysis(nextArea);
          const adjusted = weatherData ? applyWeatherAdjustment(baseResults, weatherData) : baseResults;
          setAnalysisResults((prev) => (prev ? adjusted : prev));

          const existingAnalysis = (() => {
            try {
              return JSON.parse(localStorage.getItem('latestAnalysis') || 'null');
            } catch {
              return null;
            }
          })();

          const updatedAnalysis = {
            ...(existingAnalysis || {}),
            ...adjusted,
            location: markerLabel,
            locationName: markerLabel,
            address: markerLabel,
            latitude: markerPosition[0],
            longitude: markerPosition[1],
            roofArea: nextArea,
            area: nextArea,
            grossArea: nextMetrics.grossAreaM2,
            obstacleArea: nextMetrics.obstacleAreaM2,
            obstacles: nextObstacles,
            usableArea: adjusted.panels * 2.5,
            systemSize: Number((adjusted.panels * 0.4).toFixed(1)),
            generatedAt: new Date().toISOString(),
          };
          localStorage.setItem('latestAnalysis', JSON.stringify(updatedAnalysis));
          window.dispatchEvent(
            new CustomEvent('solarscope:analysis-updated', { detail: updatedAnalysis })
          );
        }

        window.dispatchEvent(new Event('storage'));
      } catch {
        // Ignore storage errors
      }

      return nextMetrics;
    },
    [polygonCoordinates, weatherData, markerLabel, markerPosition]
  );

  useEffect(() => {
    if (initialPolygon.length >= 3 && storedRooftop && storedRooftop.roofArea !== initialArea) {
      persistStoredObstacles(initialObstacles, initialPolygon);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetRooftopSelection = useCallback(() => {
    savedAnalysisIdRef.current = null;
    setPolygonCoordinates([]);
    setObstacles([]);
    setArea(0);
    setAnalysisResults(null);
    setSaveFeedback(null);
    setIsDrawing(false);
    setIsDrawingObstacle(false);

    try {
      const existing = JSON.parse(localStorage.getItem('solarscope.rooftop') || 'null');
      const job =
        existing?.model3dJob || JSON.parse(localStorage.getItem('solarscope.model3dJob') || 'null');
      if (job) {
        const history = JSON.parse(localStorage.getItem('solarscope.model3dHistory') || '[]');
        if (!history.some((h) => h.id === job.id)) {
          history.unshift(job);
          localStorage.setItem('solarscope.model3dHistory', JSON.stringify(history.slice(0, 20)));
        }
      }
    } catch {
      // ignore
    }

    localStorage.removeItem('solarscope.rooftop');
    window.dispatchEvent(new Event('storage'));
  }, []);

  const updateLocation = useCallback(
    (position, label, bounds = null, shouldResetRooftop = false) => {
      setCenter(position);
      setLocationBounds(bounds);
      setMarkerPosition(position);
      setMarkerLabel(label);
      if (shouldResetRooftop) {
        resetRooftopSelection();
      }
      setError('');
    },
    [resetRooftopSelection]
  );

  const requestCurrentLocation = useCallback(
    ({ silent = false } = {}) => {
      if (!navigator.geolocation) {
        if (!silent) setError('Geolocation is not supported by this browser.');
        return;
      }

      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (silent && (hasUserSelectedLocation.current || polygonCoordinates.length > 0)) {
            setIsLocating(false);
            return;
          }

          const currentPosition = [position.coords.latitude, position.coords.longitude];
          updateLocation(currentPosition, 'Your current location', null, !silent);
          setQuery('Current location');
          setIsLocating(false);
        },
        (geoError) => {
          if (!silent) {
            const denied = geoError.code === geoError.PERMISSION_DENIED;
            setError(
              denied ? 'Location permission was denied.' : 'Could not fetch your current location.'
            );
          }
          setIsLocating(false);
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
      );
    },
    [updateLocation, polygonCoordinates.length]
  );

  useEffect(() => {
    const existing = getStoredRooftop();
    if (!existing || (!existing.latitude && !existing.polygonCoordinates?.length)) {
      requestCurrentLocation({ silent: true });
    }
  }, [requestCurrentLocation]);

  // Fetch weather when marker position updates
  useEffect(() => {
    window.clearTimeout(weatherDebounceRef.current);

    weatherDebounceRef.current = window.setTimeout(async () => {
      try {
        const weather = await weatherApiService.getWeather(markerPosition[0], markerPosition[1]);
        setWeatherData(weather);
      } catch {
        setWeatherData(null);
      }
    }, 600);

    return () => window.clearTimeout(weatherDebounceRef.current);
  }, [markerPosition]);

  // Fetch Google Solar API Building Insights for selected rooftop coordinates
  useEffect(() => {
    window.clearTimeout(solarDebounceRef.current);

    if (!markerPosition || markerPosition.length < 2) return undefined;

    solarDebounceRef.current = window.setTimeout(async () => {
      setGoogleSolarData(null);
      setIsLoadingSolarData(true);
      try {
        const insights = await googleSolarService.getBuildingInsights(
          markerPosition[0],
          markerPosition[1]
        );
        if (insights) {
          setGoogleSolarData(insights);
        }
      } catch (solarErr) {
        console.warn('[MapSelection] Google Solar API check:', solarErr);
      } finally {
        setIsLoadingSolarData(false);
      }
    }, 700);

    return () => window.clearTimeout(solarDebounceRef.current);
  }, [markerPosition]);

  const handleSearch = async (event) => {
    event.preventDefault();
    setIsSearching(true);
    setError('');

    try {
      const result = await geocodingService.searchLocation(query);
      hasUserSelectedLocation.current = true;
      updateLocation(result.position, result.label, result.bounds, true);
    } catch (searchError) {
      setError(searchError.message);
    } finally {
      setIsSearching(false);
    }
  };

  /**
   * Filter Google Solar panels to ONLY those that fall strictly inside the user-drawn rooftop area
   * and outside any marked obstacle zones
   */
  const panelsInDrawnArea = useMemo(() => {
    if (!googleSolarData?.solarPanels || !polygonCoordinates || polygonCoordinates.length < 3) {
      return [];
    }
    const filtered = googleSolarData.solarPanels.filter((panel) => {
      if (!panel.center) return false;
      const pt = [panel.center.latitude, panel.center.longitude];
      if (!isPointInPolygon(pt, polygonCoordinates)) return false;
      if (obstacles.length > 0) {
        for (const obs of obstacles) {
          if (isPointInPolygon(pt, obs)) return false;
        }
      }
      return true;
    });

    filtered.sort((a, b) => (b.yearlyEnergyDcKwh || 0) - (a.yearlyEnergyDcKwh || 0));
    return filtered;
  }, [googleSolarData, polygonCoordinates, obstacles]);

  const effectivePanelSlider = useMemo(() => {
    if (panelsInDrawnArea.length === 0) return panelCountSlider;
    return Math.min(panelCountSlider, panelsInDrawnArea.length);
  }, [panelCountSlider, panelsInDrawnArea.length]);

  // Energy throughput of the selected modules on the drawn rooftop
  const activeThroughputKwh = useMemo(() => {
    if (panelsInDrawnArea.length === 0) return 0;
    const active = panelsInDrawnArea.slice(0, effectivePanelSlider);
    return Math.round(active.reduce((acc, p) => acc + (p.yearlyEnergyDcKwh || 0), 0));
  }, [panelsInDrawnArea, effectivePanelSlider]);

  /**
   * Synchronizes the user-drawn rooftop and calculated analysis to ALL tabs in the sidebar
   */
  const syncToAllTabs = useCallback(
    async (
      selectedArea,
      coordinates,
      solarInsights,
      currentObstacles = obstacles,
      { forceNew = false } = {}
    ) => {
      if (!selectedArea || selectedArea <= 0) return;

      if (!forceNew && inFlightSaveRef.current) {
        try {
          await inFlightSaveRef.current;
        } catch {
          // Ignore prior save failure and continue with current sync
        }
      }

      if (forceNew) {
        savedAnalysisIdRef.current = null;
      }

      const targetAnalysisId = forceNew ? null : savedAnalysisIdRef.current || null;

      const baseResults = estimateSolarAnalysis(selectedArea);
      const weather = weatherData;
      const results = weather ? applyWeatherAdjustment(baseResults, weather) : baseResults;

      const nextMetrics = calculatePolygonMetrics(coordinates, currentObstacles);
      const latestAnalysis = {
        ...results,
        ...(targetAnalysisId ? { id: targetAnalysisId } : {}),
        location: markerLabel,
        locationName: markerLabel,
        address: markerLabel,
        latitude: markerPosition[0],
        longitude: markerPosition[1],
        roofArea: selectedArea,
        area: selectedArea,
        grossArea: nextMetrics.grossAreaM2,
        obstacleArea: nextMetrics.obstacleAreaM2,
        obstacles: currentObstacles,
        usableArea: results.panels * 2.5,
        systemSize: Number((results.panels * 0.4).toFixed(1)),
        generatedAt: new Date().toISOString(),
        googleSolarData: solarInsights
          ? {
              maxPanels: solarInsights.maxArrayPanelsCount,
              sunshineHours: solarInsights.maxSunshineHoursPerYear,
              carbonOffset: solarInsights.carbonOffsetFactorKgPerMwh,
              panelWattage: solarInsights.panelCapacityWatts,
              quality: solarInsights.quality,
            }
          : null,
      };

      const existingRooftop = getStoredRooftop();
      const existingJob =
        existingRooftop?.model3dJob ||
        (() => {
          try {
            return JSON.parse(localStorage.getItem('solarscope.model3dJob'));
          } catch {
            return null;
          }
        })();

      const rooftopData = {
        latitude: markerPosition[0],
        longitude: markerPosition[1],
        address: markerLabel,
        location: markerLabel,
        locationName: markerLabel,
        polygonCoordinates: coordinates,
        obstacles: currentObstacles,
        obstacleBufferMeters: 0.5,
        roofArea: selectedArea,
        area: selectedArea,
        grossArea: nextMetrics.grossAreaM2,
        obstacleArea: nextMetrics.obstacleAreaM2,
        ...(targetAnalysisId ? { analysisId: targetAnalysisId } : {}),
        googleSolarData: latestAnalysis.googleSolarData,
        ...(existingJob ? { model3dJob: existingJob } : {}),
      };

      localStorage.setItem('solarscope.rooftop', JSON.stringify(rooftopData));
      if (existingJob) {
        localStorage.setItem('solarscope.model3dJob', JSON.stringify(existingJob));
      }
      localStorage.setItem('latestAnalysis', JSON.stringify(latestAnalysis));
      setAnalysisResults(results);

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(
        new CustomEvent('solarscope:analysis-updated', { detail: latestAnalysis })
      );

      const savePromise = analysisApiService.saveAnalysis({
        ...(targetAnalysisId ? { id: targetAnalysisId } : {}),
        locationName: markerLabel,
        latitude: markerPosition[0],
        longitude: markerPosition[1],
        roofArea: selectedArea,
        estimatedPanels: results.panels,
        monthlyGeneration: results.monthlyGeneration,
        installationCost: results.installationCost,
        roi: results.roi,
        co2Reduction: results.co2Reduction,
        usableArea: latestAnalysis.usableArea,
        systemSize: latestAnalysis.systemSize,
        yearlyGeneration: results.yearlyGeneration,
        yearlySavings: results.yearlySavings,
        paybackPeriod: results.paybackPeriod,
      });

      inFlightSaveRef.current = savePromise;

      try {
        const savedAnalysis = await savePromise;
        savedAnalysisIdRef.current = savedAnalysis.id;

        localStorage.setItem(
          'solarscope.rooftop',
          JSON.stringify({ ...rooftopData, analysisId: savedAnalysis.id })
        );
        localStorage.setItem(
          'latestAnalysis',
          JSON.stringify({ ...latestAnalysis, id: savedAnalysis.id })
        );
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(
          new CustomEvent('solarscope:analysis-updated', {
            detail: { ...latestAnalysis, id: savedAnalysis.id },
          })
        );
        setSaveFeedback({
          type: 'success',
          message:
            'Rooftop outline saved! All sidebar tabs (Dashboard, Analysis, Solar Potential, and AI Optimizer) are now synchronized.',
        });
      } catch {
        setSaveFeedback({
          type: 'success',
          message: 'Rooftop outline saved locally & synced across all sidebar tabs!',
        });
      } finally {
        if (inFlightSaveRef.current === savePromise) {
          inFlightSaveRef.current = null;
        }
      }
    },
    [markerPosition, markerLabel, weatherData, obstacles]
  );

  // Manual point-and-click polygon completion
  const handlePolygonChange = useCallback(
    (coordinates) => {
      setPolygonCoordinates(coordinates);
      const calculatedArea = calculateRooftopArea(coordinates, obstacles);
      setArea(calculatedArea);
      setIsDrawing(false);
      setIsDrawingObstacle(false);

      if (coordinates.length >= 3 && calculatedArea > 0) {
        syncToAllTabs(calculatedArea, coordinates, googleSolarData, obstacles, { forceNew: true });
      } else if (coordinates.length >= 3) {
        persistStoredObstacles(obstacles, coordinates);
      }
    },
    [googleSolarData, syncToAllTabs, obstacles, persistStoredObstacles]
  );

  const handleObstacleComplete = useCallback(
    (obstacleCoords) => {
      if (!Array.isArray(obstacleCoords) || obstacleCoords.length < 3) return;
      const nextObstacles = [...obstacles, obstacleCoords];
      setObstacles(nextObstacles);
      setIsDrawingObstacle(false);
      const nextMetrics = persistStoredObstacles(nextObstacles, polygonCoordinates);
      if (polygonCoordinates.length >= 3) {
        setSaveFeedback({
          type: 'success',
          message: `Obstacle #${nextObstacles.length} excluded (−${nextMetrics.obstacleAreaM2.toLocaleString('en-IN')} m² total). Real usable rooftop area is now ${nextMetrics.areaM2.toLocaleString('en-IN')} m².`,
        });
      }
    },
    [obstacles, polygonCoordinates, persistStoredObstacles]
  );

  const handleRemoveObstacle = (indexToRemove) => {
    const nextObstacles = obstacles.filter((_, idx) => idx !== indexToRemove);
    setObstacles(nextObstacles);
    const nextMetrics = persistStoredObstacles(nextObstacles, polygonCoordinates);
    if (polygonCoordinates.length >= 3) {
      setSaveFeedback({
        type: 'success',
        message:
          nextObstacles.length > 0
            ? `Obstacle removed. Real usable rooftop area updated to ${nextMetrics.areaM2.toLocaleString('en-IN')} m².`
            : `All obstacles cleared. Full rooftop area restored (${nextMetrics.areaM2.toLocaleString('en-IN')} m²).`,
      });
    }
  };

  // Click on map to drop pin or re-target installation site
  const handleMapClick = useCallback(
    ({ lat, lng }) => {
      if (isDrawing || isDrawingObstacle) return;
      const formattedPos = [lat, lng];
      const pinLabel = `Site (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      updateLocation(formattedPos, pinLabel, null, false);
    },
    [isDrawing, isDrawingObstacle, updateLocation]
  );

  const handleRunAnalysis = async () => {
    if (polygonCoordinates.length < 3) {
      setError(
        'Please draw an outline around the rooftop section on the map to calculate its area and run analysis.'
      );
      return;
    }

    if (area <= 0) {
      setError(
        'Usable rooftop area is 0 m² after subtracting exclusion zones. Remove or shrink an obstacle zone to run solar analysis.'
      );
      return;
    }

    setError('');
    setIsSavingAnalysis(true);
    await syncToAllTabs(area, polygonCoordinates, googleSolarData, obstacles);
    setIsSavingAnalysis(false);
  };

  const estimatedPanels = Math.floor(area / 2.5);

  const polygonMetrics = useMemo(() => {
    return calculatePolygonMetrics(polygonCoordinates, obstacles);
  }, [polygonCoordinates, obstacles]);

  const googleFluxBounds = useMemo(() => {
    if (googleSolarData?.boundingBox) {
      return {
        south: googleSolarData.boundingBox.sw.latitude,
        north: googleSolarData.boundingBox.ne.latitude,
        west: googleSolarData.boundingBox.sw.longitude,
        east: googleSolarData.boundingBox.ne.longitude,
      };
    }
    return null;
  }, [googleSolarData]);

  const buildNavigationRooftopPayload = () => {
    const existingRooftop = getStoredRooftop();
    const existingJob =
      existingRooftop?.model3dJob ||
      (() => {
        try {
          return JSON.parse(localStorage.getItem('solarscope.model3dJob'));
        } catch {
          return null;
        }
      })();

    const rooftopData = {
      latitude: markerPosition[0],
      longitude: markerPosition[1],
      address: markerLabel,
      location: markerLabel,
      locationName: markerLabel,
      polygonCoordinates,
      obstacles,
      obstacleBufferMeters: 0.5,
      roofArea: area,
      area,
      grossArea: polygonMetrics.grossAreaM2,
      obstacleArea: polygonMetrics.obstacleAreaM2,
      ...(existingRooftop?.analysisId || savedAnalysisIdRef.current
        ? { analysisId: existingRooftop?.analysisId || savedAnalysisIdRef.current }
        : {}),
      googleSolarData,
      ...(existingJob ? { model3dJob: existingJob } : {}),
    };
    localStorage.setItem('solarscope.rooftop', JSON.stringify(rooftopData));
    if (existingJob) {
      localStorage.setItem('solarscope.model3dJob', JSON.stringify(existingJob));
    }
    return rooftopData;
  };

  const hasBoundary = polygonCoordinates.length >= 3 && (polygonMetrics.grossAreaM2 > 0 || area > 0);

  return (
    <div className="flex h-full flex-col space-y-5">
      {/* Page Header & Selection Status Strip */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#172033] sm:text-3xl">
            {t('mapSelectionTitle')}
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">{t('mapSelectionSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDrawing ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#F5A623]/40 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800 shadow-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#F5A623]" />
              <span>Tracing Rooftop Boundary</span>
            </span>
          ) : isDrawingObstacle ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-700 shadow-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              <span>Tracing Obstacle Zone</span>
            </span>
          ) : hasBoundary ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-700 shadow-sm tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <span>
                Boundary Active • {area.toLocaleString('en-IN')} m²
                {polygonMetrics.obstacleAreaM2 > 0 ? ' net' : ''}
              </span>
              {obstacles.length > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700">
                  {obstacles.length} obstacle{obstacles.length > 1 ? 's' : ''} (−
                  {polygonMetrics.obstacleAreaM2.toLocaleString('en-IN')} m²)
                </span>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#64748B] shadow-sm">
              <span className="h-2 w-2 rounded-full bg-slate-300" />
              <span>Awaiting Rooftop Outline</span>
            </span>
          )}
        </div>
      </div>

      {/* Main Split Map Workspace */}
      <Card className="grid flex-1 grid-cols-1 gap-6 overflow-hidden p-4 sm:p-6 xl:grid-cols-12">
        {/* Left Control & Telemetry Column */}
        <div className="flex flex-col space-y-5 xl:col-span-4 2xl:col-span-3">
          <SearchLocation
            query={query}
            onQueryChange={setQuery}
            onSearch={handleSearch}
            onUseMyLocation={() => requestCurrentLocation()}
            isSearching={isSearching}
            isLocating={isLocating}
            error={error}
          />

          {/* Google Solar Photogrammetry Context Card */}
          {isLoadingSolarData && (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3.5 py-2.5 text-xs font-medium text-amber-900">
              <Zap size={15} className="shrink-0 animate-pulse text-[#F5A623]" />
              <span>{t('analyzingPhotogrammetry')}</span>
            </div>
          )}

          {googleSolarData && (
            <div className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-gradient-to-br from-[#0B1424] to-[#101E32] p-4 text-xs text-white shadow-md">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-display font-bold text-[#FFC857]">
                  <Sun size={15} />
                  {t('climateProfile')}
                </span>
                <span className="rounded-full border border-[#F5A623]/30 bg-[#F5A623]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FFC857]">
                  {googleSolarData.quality} {t('qualityLabel')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-2.5">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    {t('sunshinePerYear')}
                  </span>
                  <span className="mt-0.5 block font-display text-base font-extrabold text-white tabular-nums">
                    {Math.round(googleSolarData.maxSunshineHoursPerYear)}h
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-2.5">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    {t('standardModule')}
                  </span>
                  <span className="mt-0.5 block font-display text-base font-extrabold text-[#10B981] tabular-nums">
                    {googleSolarData.panelCapacityWatts} W
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="h-px w-full bg-slate-100" />

          {/* Rooftop Boundary & Obstacle Drawing Section */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[#172033]">
                {t('targetBoundary')}
              </h3>
              {(polygonCoordinates.length > 0 || obstacles.length > 0) && (
                <button
                  type="button"
                  onClick={resetRooftopSelection}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                >
                  <Trash2 size={13} />
                  <span>{t('clearOutline')}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsDrawingObstacle(false);
                setIsDrawing((prev) => !prev);
              }}
              className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition-all ${
                isDrawing
                  ? 'border border-[#F5A623] bg-[#0B1424] text-[#FFC857] shadow-[0_12px_28px_-12px_rgba(245,166,35,0.55)] ring-4 ring-[#F5A623]/15'
                  : 'border border-slate-200/90 bg-white text-[#172033] shadow-sm hover:border-[#F5A623]/60 hover:bg-[#F5F7FB]'
              }`}
            >
              <Compass size={17} className={isDrawing ? 'text-[#FFC857]' : 'text-[#F5A623]'} />
              <span>{isDrawing ? t('drawingActive') : t('drawCustomBoundary')}</span>
            </button>

            {/* Active Drawn Rooftop Area Display */}
            {hasBoundary ? (
              <div className="space-y-3 rounded-2xl border border-[#F5A623]/30 bg-gradient-to-br from-[#F5F7FB] to-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[#172033]">
                    {t('selectedRooftopArea')}
                  </span>
                  <span className="rounded-full bg-[#0B1424] px-2.5 py-0.5 text-[10px] font-bold text-[#FFC857]">
                    {polygonMetrics.obstacleAreaM2 > 0 ? 'Net Usable Area' : t('customArea')}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-extrabold tracking-tight text-[#0B1424] tabular-nums">
                      {area.toLocaleString('en-IN')}
                    </span>
                    <span className="text-sm font-bold text-[#64748B]">m²</span>
                  </div>
                  <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                    {polygonMetrics.areaSqFt.toLocaleString('en-IN')} sq ft
                  </span>
                </div>

                {polygonMetrics.dimensionsSummary !== '-' && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-white p-3 text-[11px] text-[#172033]">
                    {polygonMetrics.obstacleAreaM2 > 0 && (
                      <>
                        <div className="flex justify-between text-[10px] tabular-nums">
                          <span className="text-[#64748B]">Gross Drawn Area:</span>
                          <span className="font-mono font-semibold text-[#172033]">
                            {polygonMetrics.grossAreaM2.toLocaleString('en-IN')} m²
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-slate-100 pb-1.5 text-[10px] tabular-nums">
                          <span className="font-semibold text-rose-600">Excluded Obstacles:</span>
                          <span className="font-mono font-bold text-rose-600">
                            −{polygonMetrics.obstacleAreaM2.toLocaleString('en-IN')} m²
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between font-bold">
                      <span className="text-[#64748B]">{t('physicalDimensions')}</span>
                      <span className="font-mono text-[#0B1424]">{polygonMetrics.dimensionsSummary}</span>
                    </div>
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#64748B]">{t('perimeter')}</span>
                      <span className="font-mono font-semibold text-[#172033]">
                        {polygonMetrics.perimeterMeters} m
                      </span>
                    </div>
                    {polygonMetrics.sideLengths.length > 0 && (
                      <div className="flex flex-wrap gap-x-2 border-t border-slate-100 pt-1.5 text-[10px] text-[#64748B]">
                        <span>{t('sides')}</span>
                        <span className="font-mono text-[#172033]">
                          {polygonMetrics.sideLengths.map((s) => `${s}m`).join(' × ')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <p className="text-xs text-[#64748B]">
                  {t('fitsApproxPanels')}{' '}
                  <strong className="font-bold text-[#172033] tabular-nums">{estimatedPanels}</strong>{' '}
                  {t('standardPanels')}
                  {panelsInDrawnArea.length > 0 &&
                    ` (${panelsInDrawnArea.length} Google Solar modules in bounds)`}
                  .
                </p>

                {/* Show Panels on Roof Toggle inside drawn perimeter */}
                {panelsInDrawnArea.length > 0 && (
                  <div className="space-y-2.5 border-t border-slate-200/80 pt-3">
                    <label className="flex cursor-pointer items-center justify-between text-[#172033]">
                      <span className="text-[11px] font-semibold">{t('showPanelsInsideRooftop')}</span>
                      <input
                        type="checkbox"
                        checked={showSolarPanels}
                        onChange={(e) => setShowSolarPanels(e.target.checked)}
                        className="h-4 w-4 cursor-pointer rounded accent-[#F5A623]"
                      />
                    </label>

                    {showSolarPanels && (
                      <div className="space-y-2 pt-0.5">
                        <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                          <span>{t('activeModulesInArea')}</span>
                          <span className="font-display font-extrabold text-[#0B1424] tabular-nums">
                            {effectivePanelSlider} / {panelsInDrawnArea.length}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max={panelsInDrawnArea.length}
                          value={effectivePanelSlider}
                          onChange={(e) => setPanelCountSlider(Number(e.target.value))}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#F5A623]"
                        />
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-2.5 text-[11px] font-medium text-[#172033]">
                          <span>
                            {t('solarYield')}{' '}
                            <strong className="font-display font-bold text-[#0B1424] tabular-nums">
                              {activeThroughputKwh.toLocaleString('en-IN')} kWh/yr
                            </strong>
                          </span>
                          <span className="shrink-0 rounded-md border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                            {t('maxRadianceFirst')}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Obstacle Exclusion Zone Controls */}
                <div className="space-y-2 border-t border-slate-200/80 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      Exclusion Zones ({obstacles.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawing(false);
                        setIsDrawingObstacle((prev) => !prev);
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                        isDrawingObstacle
                          ? 'bg-rose-500 text-white shadow-sm'
                          : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <ShieldAlert size={12} />
                      <span>{isDrawingObstacle ? 'Drawing Obstacle...' : 'Mark Obstacle'}</span>
                    </button>
                  </div>

                  {obstacles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {obstacles.map((obs, idx) => {
                        const obsArea = calculatePolygonMetrics(obs).grossAreaM2;
                        return (
                          <span
                            key={`obs-chip-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 tabular-nums"
                          >
                            <span>
                              Obstacle #{idx + 1} · {obsArea.toLocaleString('en-IN')} m²
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveObstacle(idx)}
                              className="rounded-full p-0.5 text-rose-500 hover:bg-rose-200/60 hover:text-rose-800"
                              aria-label={`Remove obstacle ${idx + 1}`}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 rounded-2xl border border-dashed border-slate-300 bg-[#F5F7FB] p-4 text-center text-xs text-[#64748B]">
                <p className="font-display font-bold text-[#172033]">{t('noBoundarySelected')}</p>
                <p className="leading-relaxed">{t('noBoundaryHint')}</p>
              </div>
            )}
          </div>

          <div className="flex-1" />

          {/* Action & Navigation Buttons */}
          <div className="mt-2 space-y-2.5">
            <button
              type="button"
              disabled={!hasBoundary || area <= 0}
              onClick={() => {
                const rooftopData = buildNavigationRooftopPayload();
                navigate('/panel-optimizer', { state: { rooftop: rooftopData } });
              }}
              className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#FFC857] py-3.5 text-sm font-bold text-[#0B1424] shadow-[0_14px_30px_-12px_rgba(245,166,35,0.65)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-12px_rgba(245,166,35,0.8)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
            >
              <Cpu size={17} />
              <span>{t('aiPanelOptimizerBtn')}</span>
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            </button>

            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={isSavingAnalysis || !hasBoundary || area <= 0}
              className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0B1424] py-3 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#101E32] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{isSavingAnalysis ? t('syncingAnalysis') : t('saveSyncAnalysisBtn')}</span>
              <Layers size={15} className="text-[#FFC857] transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              disabled={!hasBoundary || area <= 0}
              onClick={() => {
                const rooftopData = buildNavigationRooftopPayload();
                navigate('/solar-potential', { state: { rooftop: rooftopData } });
              }}
              className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#10B981]/35 bg-emerald-50/80 py-3 text-xs font-bold text-emerald-800 transition-all hover:border-[#10B981] hover:bg-emerald-100/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sun size={15} className="text-[#10B981]" />
              <span>{t('assessSolarBtn')}</span>
              <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>

        {/* Google Satellite Map Canvas */}
        <div className="relative h-full min-h-[480px] overflow-hidden rounded-2xl border border-slate-200/90 bg-[#0B1424] shadow-inner sm:min-h-[560px] xl:col-span-8 xl:min-h-[680px] 2xl:col-span-9">
          <GoogleSolarMap
            center={center}
            bounds={locationBounds}
            markerPosition={markerPosition}
            markerLabel={markerLabel}
            showLocationBadge={true}
            polygonCoordinates={polygonCoordinates}
            onPolygonChange={handlePolygonChange}
            obstacles={obstacles}
            isDrawingObstacle={isDrawingObstacle}
            onObstacleComplete={handleObstacleComplete}
            onCancelObstacleDrawing={() => setIsDrawingObstacle(false)}
            onMapClick={handleMapClick}
            isDrawingEnabled={isDrawing}
            onCancelDrawing={() => setIsDrawing(false)}
            solarPanels={googleSolarData?.solarPanels || []}
            roofSegmentStats={googleSolarData?.roofSegmentStats || []}
            panelHeightMeters={googleSolarData?.panelHeightMeters || 1.879}
            panelWidthMeters={googleSolarData?.panelWidthMeters || 1.045}
            showSolarPanels={showSolarPanels}
            panelLimit={effectivePanelSlider}
            fluxBounds={googleFluxBounds}
          />
        </div>
      </Card>

      {saveFeedback && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200/90 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-sm">
          <CheckCircle2 size={18} className="shrink-0 text-[#10B981]" />
          <span>{saveFeedback.message}</span>
        </div>
      )}

      <AnalysisResults results={analysisResults} />
    </div>
  );
};

export default MapSelection;
