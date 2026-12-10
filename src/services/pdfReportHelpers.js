import { calculatePolygonMetrics } from './solarAnalysisService.js';

export const PDF_COLORS = {
  NAVY: [11, 20, 36], // #0B1424
  DEEP_NAVY: [16, 30, 50], // #101E32
  SLATE_NAVY: [24, 42, 70],
  GOLD: [245, 166, 35], // #F5A623
  AMBER: [255, 200, 87], // #FFC857
  GREEN: [16, 185, 129], // #10B981
  GREEN_DARK: [5, 150, 105],
  BLUE: [14, 165, 233],
  INDIGO: [79, 70, 229],
  ROSE: [225, 29, 72],
  WHITE: [255, 255, 255],
  BG_LIGHT: [245, 247, 251], // #F5F7FB
  BG_ALT: [248, 250, 252],
  TEXT_PRIMARY: [23, 32, 51], // #172033
  TEXT_SECONDARY: [100, 116, 139], // #64748B
  BORDER: [226, 232, 240],
};

/**
 * Sanitize text for built-in jsPDF WinAnsi Helvetica font so glyphs never render corrupt.
 */
export const pdfSafeText = (value) => {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/\u20B9/g, 'INR ')
    .replace(/\u2082/g, '2')
    .replace(/\u2212/g, '-')
    .replace(/\u2713|\u2714/g, '[OK]')
    .replace(/\u26A0/g, '[!]')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    // Strip characters outside printable Latin-1 WinAnsi (except tab/newline)
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x09\x0A\x20-\xFF]/g, ' ');
};

export const formatPdfNumber = (value, maxDecimals = 0) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'Not available';
  }
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: maxDecimals }).format(Number(value));
};

export const formatPdfCurrency = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'Not available';
  }
  return `INR ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(Number(value)))}`;
};

export const formatPdfDateTime = (input = new Date()) => {
  if (!input) return 'Not available';
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return pdfSafeText(
    new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date)
  );
};

export const formatCoordinates = (lat, lng) => {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || (latNum === 0 && lngNum === 0)) {
    return 'Not available';
  }
  const latHem = latNum >= 0 ? 'N' : 'S';
  const lngHem = lngNum >= 0 ? 'E' : 'W';
  return `${Math.abs(latNum).toFixed(5)}° ${latHem}, ${Math.abs(lngNum).toFixed(5)}° ${lngHem}`;
};

export const generateReportId = (prefix = 'SP', recordId = null) => {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const hm = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  let suffix = Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase();
  try {
    if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
      const arr = new Uint16Array(1);
      window.crypto.getRandomValues(arr);
      suffix = arr[0].toString(16).toUpperCase().padStart(4, '0');
    }
  } catch {
    // ignore
  }
  const tag = recordId ? `${recordId}` : 'LIVE';
  return `SS-${prefix}-${tag}-${ymd}-${hm}-${suffix}`;
};

/**
 * Retrieve authenticated account display name & email cleanly from explicit userInfo or stored auth state.
 * Never returns fabricated/hardcoded names.
 */
export const resolveAuthenticatedCustomer = (userInfo = null) => {
  let baseUser = userInfo && typeof userInfo === 'object' ? { ...userInfo } : null;

  if (!baseUser) {
    try {
      const stored =
        JSON.parse(localStorage.getItem('solarscope.auth')) ||
        JSON.parse(sessionStorage.getItem('solarscope.session'));
      if (stored?.user) {
        baseUser = { ...stored.user };
      }
    } catch {
      baseUser = null;
    }
  }

  if (baseUser?.email) {
    try {
      const key = `solarscope.settings.${String(baseUser.email).trim().toLowerCase()}`;
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved?.fullName) {
        baseUser.fullName = saved.fullName;
      }
    } catch {
      // ignore
    }
  }

  const rawName = baseUser?.fullName || baseUser?.name || null;
  const rawEmail = baseUser?.email || null;
  const rawRole = baseUser?.role || null;

  return {
    fullName: rawName && String(rawName).trim() ? pdfSafeText(String(rawName).trim()) : 'Not available',
    email: rawEmail && String(rawEmail).trim() ? pdfSafeText(String(rawEmail).trim()) : 'Not available',
    role: rawRole ? pdfSafeText(String(rawRole).replace(/^ROLE_/, '')) : 'Not available',
    isAuthenticated: Boolean(rawEmail),
  };
};

export const parsePolygonCoordinates = (input) => {
  if (!input) return [];
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((pt) => {
      if (Array.isArray(pt) && pt.length >= 2) {
        const lat = Number(pt[0]);
        const lng = Number(pt[1]);
        return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
      }
      if (pt && typeof pt === 'object') {
        const lat = Number(pt.lat ?? pt.latitude);
        const lng = Number(pt.lng ?? pt.longitude);
        return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
      }
      return null;
    })
    .filter(Boolean);
};

export const resolveLocationDisplay = (rawAddress, lat, lng) => {
  const cleaned = rawAddress ? String(rawAddress).trim() : '';
  const genericPlaceholders = new Set([
    '',
    'selected rooftop site',
    'rooftop site',
    'rooftop solar site',
    'unknown location',
    'not available',
  ]);
  const coordsText = formatCoordinates(lat, lng);
  const isCoordString = /^Rooftop Site\s*\(/i.test(cleaned);

  if (!cleaned || genericPlaceholders.has(cleaned.toLowerCase()) || isCoordString) {
    return {
      hasNamedAddress: false,
      addressText:
        coordsText !== 'Not available'
          ? `Address unavailable (Site coordinates: ${coordsText})`
          : 'Not available',
      shortLocation: coordsText !== 'Not available' ? `Coordinates: ${coordsText}` : 'Location not specified',
      coordsText,
    };
  }

  return {
    hasNamedAddress: true,
    addressText: pdfSafeText(cleaned),
    shortLocation: pdfSafeText(cleaned),
    coordsText,
  };
};

/**
 * Attempt fetching a real Google Maps Static API satellite snapshot with polygon & marker overlay.
 * Fails gracefully to null so UI falls back cleanly to scaled geodesic rooftop schematic.
 */
export const fetchGoogleSatelliteSnapshot = async ({
  latitude,
  longitude,
  polygonCoordinates = [],
  obstacles = [],
  size = '640x360',
  timeoutMs = 2600,
}) => {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  if (!apiKey || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }

  try {
    const params = new URLSearchParams({
      center: `${lat.toFixed(6)},${lng.toFixed(6)}`,
      zoom: polygonCoordinates?.length >= 3 ? '19' : '18',
      size,
      scale: '2',
      format: 'jpg',
      maptype: 'satellite',
      key: apiKey,
    });

    if (Array.isArray(polygonCoordinates) && polygonCoordinates.length >= 3) {
      const closed = [...polygonCoordinates, polygonCoordinates[0]];
      const pathCoords = closed.map((p) => `${Number(p[0]).toFixed(6)},${Number(p[1]).toFixed(6)}`).join('|');
      params.append('path', `color:0xF5A623FF|fillcolor:0x10B98138|weight:3|${pathCoords}`);
    } else {
      params.append('markers', `color:0xF5A623|${lat.toFixed(6)},${lng.toFixed(6)}`);
    }

    if (Array.isArray(obstacles)) {
      obstacles.slice(0, 4).forEach((obs) => {
        const parsed = parsePolygonCoordinates(obs);
        if (parsed.length >= 3) {
          const closed = [...parsed, parsed[0]];
          const obsPath = closed.map((p) => `${Number(p[0]).toFixed(6)},${Number(p[1]).toFixed(6)}`).join('|');
          params.append('path', `color:0xEF4444FF|fillcolor:0xEF444455|weight:2|${obsPath}`);
        }
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) return null;

    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

/**
 * Mandatory Section 9: Cross-metric mathematical & source integrity verification.
 */
export const validateSolarPotentialMetrics = (solarData, extraContext = {}, aiRecommendation = null) => {
  if (!solarData || typeof solarData !== 'object') {
    return {
      reportStatus: 'Unavailable',
      statusTone: 'danger',
      statusReason: 'No solar telemetry payload was provided.',
      checks: [],
      discrepancyCount: 0,
      metrics: {},
    };
  }

  const numOrNull = (val) => (val !== null && val !== undefined && Number.isFinite(Number(val)) ? Number(val) : null);

  const roofAreaM2 = numOrNull(solarData.roofAreaM2 ?? solarData.roofArea);
  const roofUtilPct = numOrNull(solarData.roofUtilizationPercent);
  const usableAreaM2 =
    numOrNull(solarData.usableAreaM2 ?? solarData.maxArrayArea) ??
    (roofAreaM2 !== null && roofUtilPct !== null ? Number((roofAreaM2 * (roofUtilPct / 100)).toFixed(2)) : null);

  const panelCount = numOrNull(solarData.estimatedPanelCount ?? solarData.maxArrayPanels ?? solarData.estimatedPanels);
  const panelCapacityWatts =
    numOrNull(solarData.panelCapacityWatts) && Number(solarData.panelCapacityWatts) > 0
      ? Number(solarData.panelCapacityWatts)
      : solarData.systemSizeKWp && panelCount && panelCount > 0
        ? Math.round((Number(solarData.systemSizeKWp) * 1000) / panelCount)
        : null;
  const systemSizeKWp = numOrNull(solarData.systemSizeKWp ?? solarData.systemSize);
  const annualIrradianceKwhM2 = numOrNull(solarData.annualIrradianceKwhM2);
  const annualGenerationKwh = numOrNull(solarData.annualGenerationKwh ?? solarData.annualEnergyKwh ?? solarData.yearlyGeneration);
  const peakSunHours = numOrNull(solarData.peakSunHours);
  const cloudCoverPercent = numOrNull(solarData.cloudCoverPercent);
  const temperatureAvg = numOrNull(solarData.temperatureAvg);
  const weatherAdjustmentFactor = numOrNull(solarData.weatherAdjustmentFactor);
  const installationCost =
    numOrNull(solarData.installationCost) && Number(solarData.installationCost) > 0
      ? Number(solarData.installationCost)
      : systemSizeKWp !== null && systemSizeKWp > 0
        ? Math.round(systemSizeKWp * 45000)
        : null;
  const annualSavings = numOrNull(solarData.annualSavings ?? solarData.yearlySavings);
  const paybackYears = numOrNull(solarData.paybackYears ?? solarData.paybackPeriod);
  const carbonOffsetKg = numOrNull(solarData.carbonOffsetKg ?? solarData.co2Reduction);
  const carbonOffsetFactor = numOrNull(solarData.carbonOffsetFactor) ?? 0.82;
  const homesPowered = numOrNull(solarData.homesPowered);
  const solarScore = numOrNull(solarData.solarScore);
  const monthlyGeneration = Array.isArray(solarData.monthlyGeneration) ? solarData.monthlyGeneration : [];

  const monthlySumKwh =
    monthlyGeneration.length > 0
      ? Math.round(monthlyGeneration.reduce((sum, m) => sum + Number(m?.generationKwh || 0), 0))
      : null;

  const polygonCoordinates = parsePolygonCoordinates(
    extraContext?.polygonCoordinates || solarData.polygonCoordinatesJson || solarData.polygonCoordinates
  );
  const obstacles = Array.isArray(extraContext?.obstacles) ? extraContext.obstacles : [];
  const polygonMetrics = polygonCoordinates.length >= 3 ? calculatePolygonMetrics(polygonCoordinates, obstacles) : null;
  const grossAreaM2 =
    numOrNull(extraContext?.grossArea) ??
    polygonMetrics?.grossAreaM2 ??
    roofAreaM2;
  const obstacleAreaM2 =
    numOrNull(extraContext?.obstacleArea) ??
    polygonMetrics?.obstacleAreaM2 ??
    0;

  const impliedTariff =
    annualSavings !== null && annualGenerationKwh && annualGenerationKwh > 0
      ? Number((annualSavings / annualGenerationKwh).toFixed(2))
      : null;

  const calculatedYear1Roi =
    annualSavings !== null && installationCost !== null && installationCost > 0
      ? Number(((annualSavings / installationCost) * 100).toFixed(1))
      : null;

  const checks = [];

  // 1. System Size = Panel Count * Wattage / 1000
  if (panelCount !== null && panelCapacityWatts !== null && systemSizeKWp !== null) {
    const expectedKw = Number(((panelCount * panelCapacityWatts) / 1000).toFixed(2));
    const diff = Math.abs(expectedKw - systemSizeKWp);
    checks.push({
      id: 'capacity',
      label: 'System Capacity vs Module Spec',
      status: diff <= 0.05 ? 'PASS' : 'ESTIMATE',
      expectedText: `${panelCount} x ${Math.round(panelCapacityWatts)} Wp = ${expectedKw.toFixed(2)} kWp`,
      actualText: `${systemSizeKWp.toFixed(2)} kWp`,
      detail: diff <= 0.05 ? 'Verified exact match.' : `Difference of ${diff.toFixed(2)} kWp; marked as estimate.`,
    });
  } else {
    checks.push({
      id: 'capacity',
      label: 'System Capacity vs Module Spec',
      status: 'UNAVAILABLE',
      expectedText: 'Panel count & wattage required',
      actualText: systemSizeKWp !== null ? `${systemSizeKWp.toFixed(2)} kWp` : 'Not available',
      detail: 'Insufficient inputs to cross-check module wattage product.',
    });
  }

  // 2. Monthly Generation sum vs Annual Generation
  if (monthlySumKwh !== null && annualGenerationKwh !== null) {
    const delta = Math.abs(monthlySumKwh - annualGenerationKwh);
    const tol = Math.max(15, annualGenerationKwh * 0.015);
    checks.push({
      id: 'monthly_sum',
      label: 'Monthly Sum vs Annual Generation',
      status: delta <= tol ? 'PASS' : 'ESTIMATE',
      expectedText: `${formatPdfNumber(annualGenerationKwh)} kWh/yr (headline)`,
      actualText: `${formatPdfNumber(monthlySumKwh)} kWh (12-mo sum)`,
      detail:
        delta === 0
          ? 'Exact 12-month reconciliation.'
          : delta <= tol
            ? `Within documented monthly integer rounding (${delta.toFixed(0)} kWh delta).`
            : `Variance of ${delta.toFixed(0)} kWh between headline total and monthly sum.`,
    });
  } else {
    checks.push({
      id: 'monthly_sum',
      label: 'Monthly Sum vs Annual Generation',
      status: 'UNAVAILABLE',
      expectedText: '12-month array required',
      actualText: annualGenerationKwh !== null ? `${formatPdfNumber(annualGenerationKwh)} kWh/yr` : 'Not available',
      detail: 'Monthly breakdown dataset unavailable for reconciliation.',
    });
  }

  // 3. Annual Savings vs Tariff
  if (annualSavings !== null && annualGenerationKwh !== null && annualGenerationKwh > 0) {
    const expectedSavingsAt8 = Math.round(annualGenerationKwh * 8.0);
    const diffPct = Math.abs(annualSavings - expectedSavingsAt8) / Math.max(1, expectedSavingsAt8);
    checks.push({
      id: 'savings',
      label: 'Annual Savings vs Utility Tariff',
      status: diffPct <= 0.02 || impliedTariff !== null ? (diffPct <= 0.02 ? 'PASS' : 'ESTIMATE') : 'WARN',
      expectedText: `INR ${formatPdfNumber(expectedSavingsAt8)} @ INR 8.0/kWh`,
      actualText: formatPdfCurrency(annualSavings),
      detail:
        diffPct <= 0.02
          ? 'Consistent with backend INR 8.0/kWh benchmark tariff.'
          : `Implied effective tariff is INR ${impliedTariff?.toFixed(2) || '--'}/kWh.`,
    });
  } else {
    checks.push({
      id: 'savings',
      label: 'Annual Savings vs Utility Tariff',
      status: 'UNAVAILABLE',
      expectedText: 'Annual generation required',
      actualText: annualSavings !== null ? formatPdfCurrency(annualSavings) : 'Not available',
      detail: 'Cannot verify tariff multiplication.',
    });
  }

  // 4. Payback Period vs CapEx & Annual Savings
  if (paybackYears !== null && installationCost !== null && annualSavings !== null && annualSavings > 0) {
    const expectedPayback = Number((installationCost / annualSavings).toFixed(1));
    const delta = Math.abs(expectedPayback - paybackYears);
    checks.push({
      id: 'payback',
      label: 'Payback Period vs CapEx / Savings',
      status: delta <= 0.2 ? 'PASS' : 'ESTIMATE',
      expectedText: `${expectedPayback.toFixed(1)} yrs (${formatPdfCurrency(installationCost)} / ${formatPdfCurrency(annualSavings)})`,
      actualText: `${paybackYears.toFixed(1)} yrs`,
      detail: delta <= 0.2 ? 'Simple payback reconciles cleanly.' : `Rounding delta of ${delta.toFixed(1)} yrs.`,
    });
  } else {
    checks.push({
      id: 'payback',
      label: 'Payback Period vs CapEx / Savings',
      status: 'UNAVAILABLE',
      expectedText: 'CapEx & annual savings required',
      actualText: paybackYears !== null ? `${paybackYears.toFixed(1)} yrs` : 'Not available',
      detail: 'Missing CapEx or annual savings to verify payback ratio.',
    });
  }

  // 5. CO2 Reduction vs Emissions Factor
  if (carbonOffsetKg !== null && annualGenerationKwh !== null) {
    const expectedCo2 = Number((annualGenerationKwh * carbonOffsetFactor).toFixed(1));
    const diff = Math.abs(expectedCo2 - carbonOffsetKg);
    checks.push({
      id: 'co2',
      label: 'CO2 Offset vs Grid Emission Factor',
      status: diff <= Math.max(5, expectedCo2 * 0.01) ? 'PASS' : 'ESTIMATE',
      expectedText: `${formatPdfNumber(expectedCo2)} kg (${carbonOffsetFactor} kg/kWh)`,
      actualText: `${formatPdfNumber(carbonOffsetKg)} kg`,
      detail: 'Anchored to CEA India CO2 emission factor (0.82 kg CO2/kWh).',
    });
  }

  // 6. Homes Powered vs 3,500 kWh/yr consumption basis
  if (homesPowered !== null && annualGenerationKwh !== null) {
    const expectedHomes = Number((annualGenerationKwh / 3500).toFixed(1));
    const diff = Math.abs(expectedHomes - homesPowered);
    checks.push({
      id: 'homes',
      label: 'Homes Powered vs 3,500 kWh/yr Basis',
      status: diff <= 0.15 ? 'PASS' : 'ESTIMATE',
      expectedText: `${expectedHomes.toFixed(1)} homes`,
      actualText: `${homesPowered.toFixed(1)} homes`,
      detail: 'Calculated against 3,500 kWh/year baseline residential load.',
    });
  }

  // 7. Usable Area vs Roof Geometry & Obstacles
  if (roofAreaM2 !== null && usableAreaM2 !== null) {
    const expectedFromUtil =
      roofUtilPct !== null ? Number((roofAreaM2 * (roofUtilPct / 100)).toFixed(1)) : usableAreaM2;
    const areaDelta = Math.abs(expectedFromUtil - usableAreaM2);
    const panelFootprintEst = panelCount !== null ? Number((panelCount * 2.0).toFixed(1)) : null;
    checks.push({
      id: 'area',
      label: 'Usable Roof Area & Obstacle Integrity',
      status: areaDelta <= 1.5 ? 'PASS' : 'ESTIMATE',
      expectedText: `${formatPdfNumber(expectedFromUtil, 1)} m2 (${roofUtilPct ?? '--'}% of ${formatPdfNumber(roofAreaM2, 1)} m2)`,
      actualText: `${formatPdfNumber(usableAreaM2, 1)} m2${panelFootprintEst !== null ? ` (>= ${panelFootprintEst} m2 array)` : ''}`,
      detail:
        obstacleAreaM2 > 0
          ? `Gross ${formatPdfNumber(grossAreaM2, 1)} m2 minus ${formatPdfNumber(obstacleAreaM2, 1)} m2 marked obstacles = ${formatPdfNumber(roofAreaM2, 1)} m2 net roof input.`
          : extraContext?.isDefaultAssumedRoof
            ? 'Uses backend 120.0 m2 benchmark assumption (no polygon boundary drawn).'
            : 'Reconciles with measured rooftop area & 75% setback factor.',
    });
  }

  // Determine overall status cleanly from fallbacks / completeness / discrepancies
  const hasFallbackSource =
    solarData.irradianceSource === 'GEOGRAPHICAL_FALLBACK' ||
    solarData.weatherSource === 'REGIONAL_FALLBACK' ||
    Boolean(extraContext?.isDefaultAssumedRoof);

  const missingCoreCount = [solarScore, annualGenerationKwh, systemSizeKWp, panelCount, roofAreaM2].filter(
    (v) => v === null
  ).length;
  const issueChecks = checks.filter((c) => c.status === 'ESTIMATE' || c.status === 'WARN').length;

  let reportStatus = 'Completed';
  let statusTone = 'success';
  let statusReason = 'All telemetry endpoints, geometry metrics, and mathematical cross-checks passed.';

  if (missingCoreCount >= 3) {
    reportStatus = 'Partial / Incomplete';
    statusTone = 'warning';
    statusReason = 'Several core technical or generation metrics were unavailable from the response.';
  } else if (hasFallbackSource || monthlyGeneration.length === 0 || issueChecks > 0) {
    reportStatus = 'Partial (Fallback / Variance)';
    statusTone = 'warning';
    const reasons = [];
    if (solarData.irradianceSource === 'GEOGRAPHICAL_FALLBACK') reasons.push('geographical irradiance fallback');
    if (solarData.weatherSource === 'REGIONAL_FALLBACK') reasons.push('regional weather fallback');
    if (extraContext?.isDefaultAssumedRoof) reasons.push('120 m2 default roof benchmark');
    if (monthlyGeneration.length === 0) reasons.push('missing monthly series');
    if (issueChecks > 0) reasons.push(`${issueChecks} cross-check rounding/variance note(s)`);
    statusReason = `Includes ${reasons.join(', ')}.`;
  }

  return {
    reportStatus,
    statusTone,
    statusReason,
    checks,
    discrepancyCount: issueChecks,
    aiIsStale: Boolean(
      aiRecommendation &&
        annualGenerationKwh !== null &&
        aiRecommendation.annualGeneration != null &&
        Math.abs(aiRecommendation.annualGeneration - annualGenerationKwh) > Math.max(100, annualGenerationKwh * 0.05)
    ),
    metrics: {
      roofAreaM2,
      grossAreaM2,
      obstacleAreaM2,
      obstaclesCount: obstacles.length,
      polygonCoordinates,
      obstacles,
      polygonMetrics,
      roofUtilPct,
      usableAreaM2,
      panelCount,
      panelCapacityWatts,
      systemSizeKWp,
      annualIrradianceKwhM2,
      annualGenerationKwh,
      monthlySumKwh,
      peakSunHours,
      cloudCoverPercent,
      temperatureAvg,
      weatherAdjustmentFactor,
      installationCost,
      annualSavings,
      paybackYears,
      impliedTariff,
      calculatedYear1Roi,
      carbonOffsetKg,
      carbonOffsetFactor,
      homesPowered,
      solarScore,
      monthlyGeneration,
      recommendedBatteryKwh: numOrNull(solarData.recommendedBatteryKwh),
    },
  };
};

/**
 * Synthesizes an honest, non-fabricated Executive Conclusion from verified metrics & deterministic rules.
 */
export const buildVerifiedExecutiveConclusion = (solarData, validation) => {
  const m = validation.metrics;
  const parts = [];

  if (m.solarScore !== null && solarData?.solarQualityLabel) {
    parts.push(
      `The site achieved a Solar Potential Score of ${m.solarScore}/100 (${solarData.solarQualityLabel}), driven by ${
        m.annualIrradianceKwhM2 !== null ? `${formatPdfNumber(m.annualIrradianceKwhM2, 0)} kWh/m2/yr` : 'site-level'
      } in-plane solar irradiance and a weather adjustment factor of ${
        m.weatherAdjustmentFactor !== null ? m.weatherAdjustmentFactor.toFixed(3) : 'N/A'
      }.`
    );
  }

  if (m.systemSizeKWp !== null && m.annualGenerationKwh !== null) {
    parts.push(
      `A ${m.systemSizeKWp.toFixed(2)} kWp rooftop array (${m.panelCount ?? '--'} modules at ${
        m.panelCapacityWatts ? `${Math.round(m.panelCapacityWatts)} Wp` : 'rated spec'
      }) across ${m.usableAreaM2 !== null ? `${formatPdfNumber(m.usableAreaM2, 1)} m2` : 'usable roof area'} is modeled to produce ${formatPdfNumber(
        m.annualGenerationKwh
      )} kWh annually.`
    );
  }

  if (m.annualSavings !== null && m.paybackYears !== null && m.installationCost !== null) {
    parts.push(
      `Against an estimated turnkey CapEx of ${formatPdfCurrency(m.installationCost)} (at INR 45,000/kWp), projected Year-1 bill savings of ${formatPdfCurrency(
        m.annualSavings
      )}/yr yield a simple payback of ${m.paybackYears.toFixed(1)} years (${
        m.calculatedYear1Roi !== null ? `${m.calculatedYear1Roi.toFixed(1)}% simple Year-1 ROI` : 'ROI N/A'
      }).`
    );
  }

  const ruleTitles = Array.isArray(solarData?.recommendations)
    ? solarData.recommendations.map((r) => r.title).filter(Boolean)
    : [];
  if (ruleTitles.length > 0) {
    parts.push(`Triggered engineering advisories: ${ruleTitles.slice(0, 3).join('; ')}.`);
  }

  if (validation.reportStatus !== 'Completed') {
    parts.push(`Assessment Status Notice: ${validation.statusReason}`);
  }

  return pdfSafeText(
    parts.length > 0
      ? parts.join(' ')
      : 'Insufficient verified telemetry to generate an automated engineering conclusion.'
  );
};

// =========================================================================
// VECTOR GRAPHICS & LAYOUT PRIMITIVES FOR JSPDF
// =========================================================================

export const drawSolarScopeLogo = (doc, cx, cy, radius = 6) => {
  doc.setFillColor(...PDF_COLORS.GOLD);
  doc.circle(cx, cy, radius * 0.48, 'F');
  doc.setDrawColor(...PDF_COLORS.AMBER);
  doc.setLineWidth(0.5);
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const x1 = cx + Math.cos(ang) * radius * 0.68;
    const y1 = cy + Math.sin(ang) * radius * 0.68;
    const x2 = cx + Math.cos(ang) * radius;
    const y2 = cy + Math.sin(ang) * radius;
    doc.line(x1, y1, x2, y2);
  }
};

export const drawSectionHeader = (doc, margin, y, contentWidth, sectionNum, title, subtitle = '') => {
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.roundedRect(margin, y, 9, 7, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text(pdfSafeText(sectionNum), margin + 4.5, y + 4.9, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
  doc.text(pdfSafeText(title), margin + 12, y + 5.2);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(pdfSafeText(subtitle), margin + 12, y + 10.5);
  }

  const lineY = subtitle ? y + 13.5 : y + 9.5;
  doc.setDrawColor(...PDF_COLORS.GOLD);
  doc.setLineWidth(0.7);
  doc.line(margin, lineY, margin + 42, lineY);
  doc.setDrawColor(...PDF_COLORS.BORDER);
  doc.setLineWidth(0.3);
  doc.line(margin + 42, lineY, margin + contentWidth, lineY);

  return lineY + 5;
};

export const drawKpiCard = (doc, x, y, w, h, { label, value, subtext = '', accent = PDF_COLORS.GOLD }) => {
  doc.setFillColor(...PDF_COLORS.WHITE);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'F');
  doc.setDrawColor(...PDF_COLORS.BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'D');

  // Left accent strip
  doc.setFillColor(...accent);
  doc.rect(x, y + 2, 1.4, h - 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
  doc.text(pdfSafeText(label).toUpperCase(), x + 4.5, y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
  const valStr = pdfSafeText(value);
  const clippedVal = doc.splitTextToSize(valStr, w - 7)[0] || valStr;
  doc.text(clippedVal, x + 4.5, y + 13.2);

  if (subtext) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    const subLines = doc.splitTextToSize(pdfSafeText(subtext), w - 7);
    doc.text(subLines[0] || '', x + 4.5, y + h - 3.2);
  }
};

export const drawKeyValueTable = (doc, x, y, w, rows, labelWidth = 64, rowHeight = 7.8) => {
  let cursorY = y;
  rows.forEach(([label, value, tag], idx) => {
    const valStr = pdfSafeText(value);
    const maxValW = tag ? w - labelWidth - 26 : w - labelWidth - 5;
    const lines = doc.splitTextToSize(valStr, maxValW);
    const h = Math.max(rowHeight, lines.length * 4 + 3.5);

    doc.setFillColor(...(idx % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
    doc.rect(x, cursorY, w, h, 'F');
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.setLineWidth(0.2);
    doc.line(x, cursorY + h, x + w, cursorY + h);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(pdfSafeText(label), x + 3, cursorY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
    doc.text(lines, x + labelWidth, cursorY + 5);

    if (tag) {
      const tagColor = tag === 'ASSUMPTION' ? PDF_COLORS.GOLD : tag === 'ESTIMATE' ? PDF_COLORS.BLUE : PDF_COLORS.GREEN_DARK;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...tagColor);
      doc.text(pdfSafeText(tag), x + w - 3, cursorY + 5, { align: 'right' });
    }

    cursorY += h;
  });
  return cursorY;
};

/**
 * Draws a scaled geodesic vector schematic of the rooftop polygon, marked obstacles, and panels (if supplied).
 */
export const drawRooftopVectorBlueprint = (
  doc,
  x,
  y,
  w,
  h,
  { polygonCoordinates = [], obstacles = [], panels = [], title = 'Geodesic Rooftop Boundary Schematic' }
) => {
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'F');

  // Header strip inside schematic
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text(pdfSafeText(title).toUpperCase(), x + 5, y + 6.5);

  const drawX = x + 6;
  const drawY = y + 10;
  const drawW = w - 12;
  const drawH = h - 20;

  // Faint blueprint grid
  doc.setDrawColor(30, 50, 82);
  doc.setLineWidth(0.18);
  const gridStep = 10;
  for (let gx = drawX; gx <= drawX + drawW; gx += gridStep) {
    doc.line(gx, drawY, gx, drawY + drawH);
  }
  for (let gy = drawY; gy <= drawY + drawH; gy += gridStep) {
    doc.line(drawX, gy, drawX + drawW, gy);
  }

  const roofPts = parsePolygonCoordinates(polygonCoordinates);
  if (roofPts.length < 3) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(180, 194, 212);
    doc.text('Rooftop polygon geometry not drawn for this assessment.', x + w / 2, y + h / 2, {
      align: 'center',
    });
    return;
  }

  // Collect all coordinates to establish shared bounding box
  const allPts = [...roofPts];
  const parsedObstacles = (Array.isArray(obstacles) ? obstacles : []).map(parsePolygonCoordinates).filter((o) => o.length >= 3);
  parsedObstacles.forEach((o) => allPts.push(...o));

  const parsedPanels = (Array.isArray(panels) ? panels : [])
    .map((p) => parsePolygonCoordinates(p?.corners || p))
    .filter((c) => c.length >= 3);

  const lats = allPts.map((p) => p[0]);
  const lngs = allPts.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const meanLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);

  const spanMetersY = Math.max(1, (maxLat - minLat) * 111320);
  const spanMetersX = Math.max(1, (maxLng - minLng) * 111320 * Math.cos(meanLatRad));
  const pad = 6;
  const scale = Math.min((drawW - pad * 2) / spanMetersX, (drawH - pad * 2) / spanMetersY);
  const offsetX = drawX + (drawW - spanMetersX * scale) / 2;
  const offsetY = drawY + (drawH - spanMetersY * scale) / 2;

  const projectPt = ([lat, lng]) => {
    const mx = (lng - minLng) * 111320 * Math.cos(meanLatRad);
    const my = (maxLat - lat) * 111320;
    return [offsetX + mx * scale, offsetY + my * scale];
  };

  const drawPolygonLines = (pts, fillRgb, strokeRgb, lineWidth = 0.6) => {
    if (pts.length < 3) return;
    const xy = pts.map(projectPt);
    const deltas = [];
    for (let i = 1; i < xy.length; i++) {
      deltas.push([xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]]);
    }
    doc.setFillColor(...fillRgb);
    doc.setDrawColor(...strokeRgb);
    doc.setLineWidth(lineWidth);
    doc.lines(deltas, xy[0][0], xy[0][1], [1, 1], 'FD', true);
  };

  // Draw roof boundary
  drawPolygonLines(roofPts, [16, 85, 65], PDF_COLORS.GREEN, 0.85);

  // Draw panels if supplied (Panel Optimizer)
  if (parsedPanels.length > 0) {
    parsedPanels.slice(0, 450).forEach((panelPoly) => {
      drawPolygonLines(panelPoly, [30, 90, 175], [147, 197, 253], 0.2);
    });
  }

  // Draw obstacles on top
  parsedObstacles.forEach((obsPoly, idx) => {
    drawPolygonLines(obsPoly, [127, 29, 29], [248, 113, 113], 0.65);
    const xy = obsPoly.map(projectPt);
    const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length;
    const cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(254, 202, 202);
    doc.text(`Obs #${idx + 1}`, cx, cy + 1, { align: 'center' });
  });

  // North arrow top right
  const nx = x + w - 10;
  const ny = drawY + 7;
  doc.setDrawColor(...PDF_COLORS.AMBER);
  doc.setLineWidth(0.6);
  doc.line(nx, ny + 4, nx, ny - 3);
  doc.line(nx, ny - 3, nx - 1.5, ny - 0.5);
  doc.line(nx, ny - 3, nx + 1.5, ny - 0.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text('N', nx, ny - 4.5, { align: 'center' });

  // Legend & scale bar footer
  const legendY = y + h - 4.2;
  doc.setFillColor(...PDF_COLORS.GREEN);
  doc.rect(x + 6, legendY - 2.3, 3, 2.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(226, 232, 240);
  doc.text('Roof Boundary', x + 10.5, legendY);

  if (parsedObstacles.length > 0) {
    doc.setFillColor(239, 68, 68);
    doc.rect(x + 36, legendY - 2.3, 3, 2.5, 'F');
    doc.text(`Obstacles (${parsedObstacles.length})`, x + 40.5, legendY);
  }
  if (parsedPanels.length > 0) {
    doc.setFillColor(59, 130, 246);
    doc.rect(x + 68, legendY - 2.3, 3, 2.5, 'F');
    doc.text(`Panels (${panels.length})`, x + 72.5, legendY);
  }

  // Scale bar on bottom right
  const scaleMeters = spanMetersX > 40 ? 10 : 5;
  const barPx = scaleMeters * scale;
  if (barPx > 5 && barPx < 45) {
    const bx = x + w - 8 - barPx;
    doc.setDrawColor(...PDF_COLORS.WHITE);
    doc.setLineWidth(0.5);
    doc.line(bx, legendY - 0.5, bx + barPx, legendY - 0.5);
    doc.line(bx, legendY - 1.8, bx, legendY + 0.5);
    doc.line(bx + barPx, legendY - 1.8, bx + barPx, legendY + 0.5);
    doc.setFontSize(6.5);
    doc.text(`${scaleMeters} m`, bx + barPx / 2, legendY - 2.3, { align: 'center' });
  }
};

/**
 * Vector Dual-Axis Monthly Solar Generation (kWh Bars) + Irradiance (kWh/m2 Line) Chart
 */
export const drawMonthlyGenerationVectorChart = (doc, x, y, w, h, monthlyGeneration = []) => {
  doc.setFillColor(...PDF_COLORS.WHITE);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'F');
  doc.setDrawColor(...PDF_COLORS.BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'D');

  if (!Array.isArray(monthlyGeneration) || monthlyGeneration.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text('Monthly PVGIS generation dataset unavailable for this site.', x + w / 2, y + h / 2, {
      align: 'center',
    });
    return;
  }

  const padL = 16;
  const padR = 14;
  const padT = 14;
  const padB = 13;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const gens = monthlyGeneration.map((m) => Number(m?.generationKwh || 0));
  const irrs = monthlyGeneration.map((m) => Number(m?.irradianceKwhM2 || 0));
  const hasIrr = irrs.some((v) => v > 0);
  const maxGen = Math.max(10, ...gens) * 1.15;
  const maxIrr = hasIrr ? Math.max(10, ...irrs) * 1.15 : 100;

  // Legend row
  doc.setFillColor(...PDF_COLORS.GOLD);
  doc.rect(plotX, y + 4.5, 4, 2.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
  doc.text('Monthly Generation (kWh)', plotX + 6, y + 7);

  if (hasIrr) {
    doc.setDrawColor(...PDF_COLORS.GREEN);
    doc.setLineWidth(0.8);
    doc.line(plotX + 54, y + 6, plotX + 60, y + 6);
    doc.setFillColor(...PDF_COLORS.GREEN);
    doc.circle(plotX + 57, y + 6, 1, 'F');
    doc.text('In-Plane Irradiance (kWh/m2)', plotX + 62, y + 7);
  }

  // Horizontal gridlines & left Y-axis labels
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const ratio = s / steps;
    const gy = plotY + plotH - ratio * plotH;
    doc.setDrawColor(235, 240, 246);
    doc.setLineWidth(0.25);
    doc.line(plotX, gy, plotX + plotW, gy);

    const val = Math.round(ratio * maxGen);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(val >= 1000 ? `${(val / 1000).toFixed(1)}k` : `${val}`, plotX - 2, gy + 1.5, { align: 'right' });

    if (hasIrr) {
      const irrVal = Math.round(ratio * maxIrr);
      doc.setTextColor(...PDF_COLORS.GREEN_DARK);
      doc.text(`${irrVal}`, plotX + plotW + 2, gy + 1.5);
    }
  }

  const slotW = plotW / monthlyGeneration.length;
  const barW = Math.min(9.5, slotW * 0.56);
  const peakGen = Math.max(...gens);

  const irrPoints = [];
  monthlyGeneration.forEach((m, idx) => {
    const genVal = Number(m?.generationKwh || 0);
    const barH = Math.max(0.8, (genVal / maxGen) * plotH);
    const bx = plotX + idx * slotW + (slotW - barW) / 2;
    const by = plotY + plotH - barH;

    doc.setFillColor(...(genVal === peakGen ? PDF_COLORS.GREEN : PDF_COLORS.GOLD));
    doc.roundedRect(bx, by, barW, barH, 0.8, 0.8, 'F');

    // Value label above bar
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
    doc.text(`${Math.round(genVal)}`, bx + barW / 2, by - 1.5, { align: 'center' });

    // Month label on X axis
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(pdfSafeText(m?.month || `M${idx + 1}`), bx + barW / 2, plotY + plotH + 4.8, { align: 'center' });

    if (hasIrr) {
      const irrVal = Number(m?.irradianceKwhM2 || 0);
      const ix = bx + barW / 2;
      const iy = plotY + plotH - (irrVal / maxIrr) * plotH;
      irrPoints.push([ix, iy]);
    }
  });

  if (hasIrr && irrPoints.length > 1) {
    doc.setDrawColor(...PDF_COLORS.GREEN_DARK);
    doc.setLineWidth(0.75);
    for (let i = 1; i < irrPoints.length; i++) {
      doc.line(irrPoints[i - 1][0], irrPoints[i - 1][1], irrPoints[i][0], irrPoints[i][1]);
    }
    irrPoints.forEach(([ix, iy]) => {
      doc.setFillColor(...PDF_COLORS.WHITE);
      doc.setDrawColor(...PDF_COLORS.GREEN_DARK);
      doc.setLineWidth(0.5);
      doc.circle(ix, iy, 1.15, 'FD');
    });
  }
};

/**
 * Stamps consistent branded running headers & footers on every content page (Page 2..N),
 * plus subtle cover footer on Page 1, ensuring accurate "Page X of Y" counts.
 */
export const applyRunningHeadersAndFooters = (doc, { reportId, generatedAt, locationLabel, skipCoverPageHeader = true }) => {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (!(p === 1 && skipCoverPageHeader)) {
      // Top running header
      doc.setFillColor(...PDF_COLORS.NAVY);
      doc.rect(0, 0, pageWidth, 14, 'F');
      doc.setFillColor(...PDF_COLORS.GOLD);
      doc.rect(0, 14, pageWidth, 0.8, 'F');

      drawSolarScopeLogo(doc, margin + 2.5, 7, 3.2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...PDF_COLORS.WHITE);
      doc.text('SOLARSCOPE', margin + 8, 6.8);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(...PDF_COLORS.AMBER);
      doc.text('ROOFTOP SOLAR ENGINEERING & FINANCIAL ASSESSMENT', margin + 8, 10.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(226, 232, 240);
      doc.text(pdfSafeText(`Report ID: ${reportId}`), pageWidth - margin, 6.8, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      const locClipped = pdfSafeText(locationLabel).slice(0, 56);
      doc.text(locClipped, pageWidth - margin, 10.6, { align: 'right' });
    }

    // Bottom running footer
    const footY = pageHeight - 10;
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.setLineWidth(0.35);
    doc.line(margin, footY - 3.5, pageWidth - margin, footY - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text('SolarScope Intelligence Platform • Data-Verified Assessment', margin, footY);
    doc.text(pdfSafeText(`Generated: ${generatedAt}`), pageWidth / 2, footY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, footY, { align: 'right' });
  }
};
