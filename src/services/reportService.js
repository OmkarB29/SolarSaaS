import { jsPDF } from 'jspdf';
import {
  PDF_COLORS,
  pdfSafeText,
  formatPdfNumber,
  formatPdfCurrency,
  formatPdfDateTime,
  generateReportId,
  resolveAuthenticatedCustomer,
  resolveLocationDisplay,
  parsePolygonCoordinates,
  fetchGoogleSatelliteSnapshot,
  validateSolarPotentialMetrics,
  buildVerifiedExecutiveConclusion,
  drawSolarScopeLogo,
  drawSectionHeader,
  drawKpiCard,
  drawKeyValueTable,
  drawRooftopVectorBlueprint,
  drawMonthlyGenerationVectorChart,
  applyRunningHeadersAndFooters,
} from './pdfReportHelpers.js';
import { calculatePolygonMetrics, getCostPerKw } from './solarAnalysisService.js';

export const getLatestAnalysis = () => {
  try {
    return JSON.parse(localStorage.getItem('latestAnalysis'));
  } catch {
    return null;
  }
};

const arrayBufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
};

const exportPdfArtifact = (doc, filename, reportId, shouldSave = true) => {
  const arrayBuffer = doc.output('arraybuffer');
  const base64 = arrayBufferToBase64(arrayBuffer);
  if (shouldSave) {
    doc.save(filename);
  }
  return {
    doc,
    filename,
    reportId,
    base64,
    byteLength: arrayBuffer.byteLength,
  };
};

const drawCalloutBox = (doc, x, y, w, { title, body, borderColor = PDF_COLORS.GOLD, fillColor = PDF_COLORS.BG_LIGHT }) => {
  const safeTitle = pdfSafeText(title);
  const safeBody = pdfSafeText(body);
  const bodyLines = doc.splitTextToSize(safeBody, w - 10);
  const boxH = Math.max(18, 10 + bodyLines.length * 4.1 + 4);

  doc.setFillColor(...fillColor);
  doc.roundedRect(x, y, w, boxH, 2.2, 2.2, 'F');
  doc.setDrawColor(...PDF_COLORS.BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, boxH, 2.2, 2.2, 'D');

  doc.setFillColor(...borderColor);
  doc.rect(x, y + 1.5, 1.8, boxH - 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
  doc.text(safeTitle, x + 5, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
  doc.text(bodyLines, x + 5, y + 11.5);

  return y + boxH;
};

const drawStatusChip = (doc, x, y, text, tone = 'success') => {
  const safe = pdfSafeText(text);
  const bg =
    tone === 'success'
      ? [220, 252, 231]
      : tone === 'warning'
        ? [254, 243, 199]
        : [254, 226, 226];
  const fg =
    tone === 'success'
      ? [21, 128, 61]
      : tone === 'warning'
        ? [180, 83, 9]
        : [190, 18, 60];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const chipW = Math.min(82, doc.getTextWidth(safe) + 8);
  doc.setFillColor(...bg);
  doc.roundedRect(x, y, chipW, 6.2, 2, 2, 'F');
  doc.setTextColor(...fg);
  doc.text(safe, x + 4, y + 4.3);
  return chipW;
};

const addCleanPage = (doc, topY = 22) => {
  doc.addPage();
  return topY;
};

/**
 * Builds the comprehensive multi-page SolarScope Solar Potential Engineering & Financial Assessment PDF.
 * Returns { doc, filename, reportId, base64, byteLength } so download & email reuse identical bytes.
 */
export const generateSolarPotentialReportPdf = async (
  solarData,
  userInfo = null,
  aiRecommendation = null,
  language = null,
  extraContext = null
) => {
  if (!solarData) return null;

  const lang = language || localStorage.getItem('solarscope.language') || 'en';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Resolve real stored rooftop geometry if caller omitted extraContext
  let storedRooftop = null;
  try {
    storedRooftop = JSON.parse(localStorage.getItem('solarscope.rooftop'));
  } catch {
    storedRooftop = null;
  }

  const effectiveContext = {
    ...(extraContext || {}),
    polygonCoordinates:
      extraContext?.polygonCoordinates ||
      solarData.polygonCoordinatesJson ||
      solarData.polygonCoordinates ||
      storedRooftop?.polygonCoordinates ||
      null,
    obstacles:
      Array.isArray(extraContext?.obstacles) && extraContext.obstacles.length > 0
        ? extraContext.obstacles
        : Array.isArray(storedRooftop?.obstacles)
          ? storedRooftop.obstacles
          : [],
  };

  const customer = resolveAuthenticatedCustomer(userInfo);
  const locationInfo = resolveLocationDisplay(solarData.address, solarData.latitude, solarData.longitude);
  const validation = validateSolarPotentialMetrics(solarData, effectiveContext, aiRecommendation);
  const m = validation.metrics;

  const generatedNow = new Date();
  const generatedDateText = formatPdfDateTime(generatedNow);
  const analysisTimestampRaw =
    solarData.assessedAt || solarData.createdAt || effectiveContext?.assessedTimestamp || null;
  const analysisDateText = analysisTimestampRaw
    ? formatPdfDateTime(analysisTimestampRaw)
    : 'Current live session (unsaved)';
  const reportId = generateReportId('SP', solarData.id || solarData.analysisId || null);
  const projectName = pdfSafeText(
    effectiveContext?.projectName ||
      solarData.projectName ||
      solarData.reportName ||
      solarData.proposalName ||
      (locationInfo.hasNamedAddress ? `Rooftop Solar — ${locationInfo.shortLocation.slice(0, 48)}` : 'Rooftop Solar Potential Assessment')
  );

  // Attempt fetching a real Google Maps satellite snapshot (graceful timeout fallback)
  const satelliteImageDataUrl =
    effectiveContext?.satelliteSnapshotDataUrl ||
    (await fetchGoogleSatelliteSnapshot({
      latitude: solarData.latitude,
      longitude: solarData.longitude,
      polygonCoordinates: m.polygonCoordinates,
      obstacles: m.obstacles,
    }));

  // =========================================================================
  // PAGE 1 — COVER PAGE & CUSTOMER / PROJECT DOSSIER
  // =========================================================================
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setFillColor(...PDF_COLORS.GOLD);
  doc.rect(0, 88, pageWidth, 2.2, 'F');
  doc.setFillColor(...PDF_COLORS.GREEN);
  doc.rect(0, 88, 52, 2.2, 'F');

  // Top bar branding on Cover
  drawSolarScopeLogo(doc, margin + 6, 20, 6.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('SOLARSCOPE', margin + 15, 19.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text('LIVING SOLAR INTELLIGENCE PLATFORM', margin + 15, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(180, 196, 218);
  doc.text(pdfSafeText(`REPORT ID: ${reportId}`), pageWidth - margin, 19.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(`LANG: ${lang.toUpperCase()} • STANDARD: A4 ENGINEERING`), pageWidth - margin, 24, {
    align: 'right',
  });

  // Cover Main Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('Rooftop Solar Potential &', margin, 44);
  doc.text('Feasibility Assessment', margin, 53);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text('Technical, Energy, and Financial Analysis', margin, 62.5);

  // Location & Status badge in cover hero
  doc.setFillColor(...PDF_COLORS.DEEP_NAVY);
  doc.roundedRect(margin, 69, contentWidth, 12, 2, 2, 'F');
  doc.setDrawColor(50, 72, 108);
  doc.roundedRect(margin, 69, contentWidth, 12, 2, 2, 'D');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...PDF_COLORS.WHITE);
  const coverLocLines = doc.splitTextToSize(pdfSafeText(`Site: ${locationInfo.shortLocation}`), contentWidth - 46);
  doc.text(coverLocLines[0] || '', margin + 4, 76.3);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.GREEN);
  doc.text(pdfSafeText(`STATUS: ${validation.reportStatus.toUpperCase()}`), pageWidth - margin - 4, 76.3, {
    align: 'right',
  });

  // Visual Rooftop Preview Box on Cover Page (Satellite Snapshot OR Geodesic Vector Schematic)
  let cy = 97;
  const previewH = 66;
  if (satelliteImageDataUrl) {
    doc.setFillColor(...PDF_COLORS.WHITE);
    doc.roundedRect(margin, cy, contentWidth, previewH, 2.5, 2.5, 'F');
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.roundedRect(margin, cy, contentWidth, previewH, 2.5, 2.5, 'D');
    try {
      const imgFmt = satelliteImageDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(satelliteImageDataUrl, imgFmt, margin + 2, cy + 2, contentWidth - 4, previewH - 11);
    } catch {
      drawRooftopVectorBlueprint(doc, margin, cy, contentWidth, previewH, {
        polygonCoordinates: m.polygonCoordinates,
        obstacles: m.obstacles,
        title: 'Geodesic Rooftop Boundary Schematic (Raster Render Unavailable)',
      });
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(
      pdfSafeText(
        `Google Satellite Rooftop Snapshot • ${locationInfo.coordsText}${
          m.obstaclesCount > 0 ? ` • ${m.obstaclesCount} obstacle zone(s) marked` : ''
        }`
      ),
      margin + 4,
      cy + previewH - 3.2
    );
  } else {
    drawRooftopVectorBlueprint(doc, margin, cy, contentWidth, previewH, {
      polygonCoordinates: m.polygonCoordinates,
      obstacles: m.obstacles,
      title:
        m.polygonCoordinates.length >= 3
          ? 'Geodesic Rooftop & Exclusion Boundary Schematic (Satellite Snapshot Unavailable)'
          : `Site Reference Coordinate Schematic (${locationInfo.coordsText})`,
    });
  }

  cy += previewH + 7;

  // Section: Customer & Project Dossier Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...PDF_COLORS.NAVY);
  doc.text('CUSTOMER & PROJECT DOCUMENTATION DOSSIER', margin, cy);
  cy += 2.5;
  doc.setDrawColor(...PDF_COLORS.GOLD);
  doc.setLineWidth(0.7);
  doc.line(margin, cy, pageWidth - margin, cy);
  cy += 3;

  const dossierRows = [
    ['Customer Name', customer.fullName],
    ['Account Email', customer.email],
    ['Project Name', projectName],
    ['Project Location', locationInfo.addressText],
    ['Site Coordinates', locationInfo.coordsText],
    ['Report ID', reportId],
    ['Generated Date & Time', generatedDateText],
    ['Analysis Timestamp', analysisDateText],
    ['Assessment Status', `${validation.reportStatus} — ${validation.statusReason}`],
  ];

  drawKeyValueTable(doc, margin, cy, contentWidth, dossierRows, 54, 7.6);

  // =========================================================================
  // PAGE 2 — EXECUTIVE SUMMARY & DATA INTEGRITY VALIDATION
  // =========================================================================
  let y = addCleanPage(doc, 22);
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '01',
    'Executive Summary',
    'High-level site viability, energy yield, financial return, and cross-metric integrity verification'
  );

  // 3 x 3 KPI Grid
  const gap = 3.5;
  const kpiW = (contentWidth - gap * 2) / 3;
  const kpiH = 22.5;
  const kpiItems = [
    {
      label: 'Solar Potential Score',
      value: m.solarScore !== null ? `${m.solarScore} / 100` : 'Not available',
      subtext: solarData.solarQualityLabel || 'Normalized irradiance index',
      accent: PDF_COLORS.GOLD,
    },
    {
      label: 'Measured / Input Roof Area',
      value: m.roofAreaM2 !== null ? `${formatPdfNumber(m.roofAreaM2, 1)} m2` : 'Not available',
      subtext:
        m.obstacleAreaM2 > 0
          ? `Gross ${formatPdfNumber(m.grossAreaM2, 1)} m2 (-${formatPdfNumber(m.obstacleAreaM2, 0)} m2 obs)`
          : effectiveContext?.isDefaultAssumedRoof
            ? '120.0 m2 benchmark fallback'
            : 'Site boundary input',
      accent: PDF_COLORS.NAVY,
    },
    {
      label: 'Usable Array Area',
      value: m.usableAreaM2 !== null ? `${formatPdfNumber(m.usableAreaM2, 1)} m2` : 'Not available',
      subtext: m.roofUtilPct !== null ? `${formatPdfNumber(m.roofUtilPct, 1)}% utilization after setbacks` : 'Setback factor N/A',
      accent: PDF_COLORS.INDIGO,
    },
    {
      label: 'Installed System Capacity',
      value: m.systemSizeKWp !== null ? `${m.systemSizeKWp.toFixed(2)} kWp` : 'Not available',
      subtext:
        m.panelCount !== null && m.panelCapacityWatts !== null
          ? `${m.panelCount} x ${Math.round(m.panelCapacityWatts)} Wp rated array`
          : 'DC peak array nameplate',
      accent: PDF_COLORS.BLUE,
    },
    {
      label: 'Estimated Panel Count',
      value: m.panelCount !== null ? `${formatPdfNumber(m.panelCount)} modules` : 'Not available',
      subtext: m.panelCapacityWatts ? `${Math.round(m.panelCapacityWatts)}W Monocrystalline` : 'Module spec unavailable',
      accent: PDF_COLORS.GREEN,
    },
    {
      label: 'Annual Energy Generation',
      value: m.annualGenerationKwh !== null ? `${formatPdfNumber(m.annualGenerationKwh)} kWh` : 'Not available',
      subtext:
        m.annualGenerationKwh !== null
          ? `Avg ~${formatPdfNumber(Math.round(m.annualGenerationKwh / 12))} kWh/month`
          : 'Generation unavailable',
      accent: PDF_COLORS.GOLD,
    },
    {
      label: 'Estimated Annual Savings',
      value: formatPdfCurrency(m.annualSavings),
      subtext: m.impliedTariff !== null ? `At INR ${m.impliedTariff.toFixed(2)}/kWh benchmark tariff` : 'Tariff benchmark N/A',
      accent: PDF_COLORS.GREEN_DARK,
    },
    {
      label: 'Estimated Payback Period',
      value: m.paybackYears !== null ? `${formatPdfNumber(m.paybackYears, 1)} years` : 'Not available',
      subtext: m.installationCost !== null ? `CapEx ${formatPdfCurrency(m.installationCost)}` : 'Capital estimate N/A',
      accent: PDF_COLORS.BLUE,
    },
    {
      label: 'Annual CO2 Reduction',
      value: m.carbonOffsetKg !== null ? `${formatPdfNumber(m.carbonOffsetKg)} kg CO2` : 'Not available',
      subtext: `CEA factor: ${m.carbonOffsetFactor} kg CO2/kWh`,
      accent: PDF_COLORS.GREEN,
    },
  ];

  kpiItems.forEach((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    drawKpiCard(doc, margin + col * (kpiW + gap), y + row * (kpiH + gap), kpiW, kpiH, item);
  });

  y += Math.ceil(kpiItems.length / 3) * (kpiH + gap) + 3;

  // Executive Conclusion Box
  const conclusionText = buildVerifiedExecutiveConclusion(solarData, validation);
  y = drawCalloutBox(doc, margin, y, contentWidth, {
    title: 'Executive Engineering Conclusion (Derived Strictly From Verified Site Results)',
    body: conclusionText,
    borderColor: validation.statusTone === 'success' ? PDF_COLORS.GREEN : PDF_COLORS.GOLD,
    fillColor: PDF_COLORS.BG_LIGHT,
  });

  y += 6;

  // Mandatory Section 9: Cross-Metric Data Accuracy & Validation Table
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '02',
    'Data Accuracy & Cross-Metric Validation Audit',
    'Pre-render mathematical reconciliation across geometry, irradiance, savings, payback, and carbon equations'
  );

  // Table Header
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.rect(margin, y, contentWidth, 7.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('VERIFICATION CHECK', margin + 3, y + 4.9);
  doc.text('MODELED / EXPECTED', margin + 60, y + 4.9);
  doc.text('REPORTED VALUE', margin + 112, y + 4.9);
  doc.text('STATUS', margin + contentWidth - 3, y + 4.9, { align: 'right' });
  y += 7.2;

  validation.checks.forEach((chk, idx) => {
    const detailLines = doc.splitTextToSize(pdfSafeText(chk.detail), contentWidth - 8);
    const rowH = 10 + detailLines.length * 3.4;
    if (y + rowH > pageHeight - 18) {
      y = addCleanPage(doc, 22);
    }

    doc.setFillColor(...(idx % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
    doc.rect(margin, y, contentWidth, rowH, 'F');
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.line(margin, y + rowH, margin + contentWidth, y + rowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
    doc.text(pdfSafeText(chk.label), margin + 3, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(doc.splitTextToSize(pdfSafeText(chk.expectedText), 48)[0] || '', margin + 60, y + 4.8);
    doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
    doc.text(doc.splitTextToSize(pdfSafeText(chk.actualText), 38)[0] || '', margin + 112, y + 4.8);

    const statusColor =
      chk.status === 'PASS'
        ? PDF_COLORS.GREEN_DARK
        : chk.status === 'UNAVAILABLE'
          ? PDF_COLORS.TEXT_SECONDARY
          : PDF_COLORS.GOLD;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...statusColor);
    doc.text(chk.status, margin + contentWidth - 3, y + 4.8, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(detailLines, margin + 3, y + 9.2);

    y += rowH;
  });

  // =========================================================================
  // PAGE 3 — ROOFTOP TECHNICAL ASSESSMENT
  // =========================================================================
  y = addCleanPage(doc, 22);
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '03',
    'Rooftop Technical Assessment',
    'Boundary measurements, obstacle exclusions, module sizing, and spatial schematic'
  );

  // Side-by-side imagery / vector schematic if Satellite image exists, else full-width crisp vector schematic
  const techMapH = 66;
  if (satelliteImageDataUrl && m.polygonCoordinates.length >= 3) {
    const halfW = (contentWidth - 4) / 2;
    doc.setFillColor(...PDF_COLORS.WHITE);
    doc.roundedRect(margin, y, halfW, techMapH, 2.2, 2.2, 'F');
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.roundedRect(margin, y, halfW, techMapH, 2.2, 2.2, 'D');
    try {
      const imgFmt = satelliteImageDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(satelliteImageDataUrl, imgFmt, margin + 1.5, y + 1.5, halfW - 3, techMapH - 9);
    } catch {
      // ignore if raster insert fails
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text('Satellite Imagery w/ Boundary Overlay', margin + 3, y + techMapH - 2.6);

    drawRooftopVectorBlueprint(doc, margin + halfW + 4, y, halfW, techMapH, {
      polygonCoordinates: m.polygonCoordinates,
      obstacles: m.obstacles,
      title: 'Scaled Geodesic Roof & Obstacles Blueprint',
    });
  } else if (satelliteImageDataUrl) {
    doc.setFillColor(...PDF_COLORS.WHITE);
    doc.roundedRect(margin, y, contentWidth, techMapH, 2.2, 2.2, 'F');
    doc.setDrawColor(...PDF_COLORS.BORDER);
    doc.roundedRect(margin, y, contentWidth, techMapH, 2.2, 2.2, 'D');
    try {
      const imgFmt = satelliteImageDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(satelliteImageDataUrl, imgFmt, margin + 2, y + 2, contentWidth - 4, techMapH - 9);
    } catch {
      // ignore
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(
      `Satellite site view centered at ${locationInfo.coordsText} (Custom polygon boundary not drawn)`,
      margin + 4,
      y + techMapH - 2.6
    );
  } else {
    drawRooftopVectorBlueprint(doc, margin, y, contentWidth, techMapH, {
      polygonCoordinates: m.polygonCoordinates,
      obstacles: m.obstacles,
      title:
        m.polygonCoordinates.length >= 3
          ? 'Scaled Geodesic Rooftop & Exclusion Boundary Schematic'
          : 'Rooftop Boundary Schematic (Draw roof boundary on Map Selection for scaled blueprint)',
    });
  }

  y += techMapH + 6;

  // Obstacle & Geometry Table
  const perimeterText =
    m.polygonMetrics?.perimeterMeters > 0 ? `${formatPdfNumber(m.polygonMetrics.perimeterMeters, 1)} m` : 'Not available';
  const dimText = m.polygonMetrics?.dimensionsSummary || 'Not available';

  const roofSpecRows = [
    ['Verified Site Address', locationInfo.addressText, 'VERIFIED'],
    ['Geographic Coordinates', locationInfo.coordsText, 'VERIFIED'],
    [
      'Geometry Input Source',
      effectiveContext?.isDefaultAssumedRoof
        ? '120.0 m2 Benchmark Default (No rooftop polygon drawn)'
        : m.polygonCoordinates.length >= 3
          ? `Geodesic Polygon Boundary (${m.polygonCoordinates.length} vertices)`
          : 'User / Saved Rooftop Area Value',
      effectiveContext?.isDefaultAssumedRoof ? 'ASSUMPTION' : 'VERIFIED',
    ],
    [
      'Gross Rooftop Area',
      m.grossAreaM2 !== null
        ? `${formatPdfNumber(m.grossAreaM2, 1)} m2 (${formatPdfNumber(m.grossAreaM2 * 10.7639, 0)} sq ft)`
        : 'Not available',
    ],
    [
      'Marked Obstacles / Exclusions',
      m.obstaclesCount > 0
        ? `${m.obstaclesCount} zone(s) deducting ${formatPdfNumber(m.obstacleAreaM2, 1)} m2`
        : 'None marked on map (0 m2 deducted)',
    ],
    [
      'Net Rooftop Area (Post-Obstacle)',
      m.roofAreaM2 !== null ? `${formatPdfNumber(m.roofAreaM2, 1)} m2` : 'Not available',
    ],
    [
      'Usable Array Area & Setback Model',
      m.usableAreaM2 !== null
        ? `${formatPdfNumber(m.usableAreaM2, 1)} m2 (${m.roofUtilPct !== null ? `${formatPdfNumber(m.roofUtilPct, 1)}%` : '75%'} structural setback & spacing allowance)`
        : 'Not available',
      'ASSUMPTION',
    ],
    ['Perimeter / Approx. Envelope', `${perimeterText} | ${dimText}`],
    [
      'Photovoltaic Module Specification',
      m.panelCapacityWatts
        ? `${Math.round(m.panelCapacityWatts)} Wp Monocrystalline (2.0 m2 backend footprint basis)`
        : 'Not available',
      'ASSUMPTION',
    ],
    [
      'Estimated Module Count',
      m.panelCount !== null ? `${formatPdfNumber(m.panelCount)} modules` : 'Not available',
    ],
    [
      'Total Installed DC Capacity',
      m.systemSizeKWp !== null ? `${m.systemSizeKWp.toFixed(2)} kWp` : 'Not available',
    ],
    [
      'Array Layout / Orientation',
      solarData.roofSegmentsCount > 0
        ? `${solarData.roofSegmentsCount} Google Solar roof segment(s) detected`
        : 'Aggregate flat/tilted plane sizing (Use Panel Optimizer for row-level azimuth & CAD)',
    ],
  ];

  y = drawKeyValueTable(doc, margin, y, contentWidth, roofSpecRows, 62, 7.6);
  y += 5;

  y = drawCalloutBox(doc, margin, y, contentWidth, {
    title: 'Technical Sizing Methodology',
    body:
      'Net rooftop area subtracts clipped obstacle polygons from the geodesic roof boundary (WGS84 / Google Spherical geometry). ' +
      'The backend PVGIS sizing engine applies a 75% structural utilization factor (25% reserve for parapet setbacks, maintenance walkways, and inter-row shading clearance) and allocates 2.0 m2 per 400 Wp module: Panel Count = floor(Usable Area / 2.0), Capacity (kWp) = Panel Count * 400 W / 1000.',
    borderColor: PDF_COLORS.BLUE,
  });

  // =========================================================================
  // PAGE 4 — ENERGY GENERATION & METEOROLOGICAL ANALYSIS
  // =========================================================================
  y = addCleanPage(doc, 22);
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '04',
    'Energy Generation & Meteorological Analysis',
    'European Commission PVGIS solar irradiation combined with Open-Meteo meteorological telemetry'
  );

  // 4-card weather & irradiance strip
  const eGap = 3;
  const eW = (contentWidth - eGap * 3) / 4;
  const eCards = [
    {
      label: 'Annual Irradiance',
      value: m.annualIrradianceKwhM2 !== null ? `${formatPdfNumber(m.annualIrradianceKwhM2, 0)} kWh/m2` : 'N/A',
      subtext: solarData.irradianceSource === 'GEOGRAPHICAL_FALLBACK' ? 'Geographical fallback' : 'PVGIS v5.3 in-plane',
      accent: PDF_COLORS.GOLD,
    },
    {
      label: 'Peak Sun Hours',
      value: m.peakSunHours !== null ? `${formatPdfNumber(m.peakSunHours, 2)} hrs/d` : 'N/A',
      subtext: 'Daily average insolation',
      accent: PDF_COLORS.AMBER,
    },
    {
      label: 'Cloud Cover & Temp',
      value: m.cloudCoverPercent !== null ? `${formatPdfNumber(m.cloudCoverPercent, 1)}% cloud` : 'N/A',
      subtext: m.temperatureAvg !== null ? `Ambient: ${formatPdfNumber(m.temperatureAvg, 1)} C (info only)` : 'Temp N/A',
      accent: PDF_COLORS.BLUE,
    },
    {
      label: 'Weather Adj. Factor',
      value: m.weatherAdjustmentFactor !== null ? m.weatherAdjustmentFactor.toFixed(3) : 'N/A',
      subtext: solarData.weatherSource === 'OPEN_METEO_LIVE' ? 'Open-Meteo live model' : 'Regional weather profile',
      accent: PDF_COLORS.GREEN,
    },
  ];
  eCards.forEach((c, i) => drawKpiCard(doc, margin + i * (eW + eGap), y, eW, 21.5, c));
  y += 26;

  // Vector Monthly Chart
  drawMonthlyGenerationVectorChart(doc, margin, y, contentWidth, 64, m.monthlyGeneration);
  y += 69;

  // Monthly Data Table (12 months)
  if (m.monthlyGeneration.length > 0) {
    doc.setFillColor(...PDF_COLORS.NAVY);
    doc.rect(margin, y, contentWidth, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...PDF_COLORS.WHITE);
    doc.text('MONTH', margin + 4, y + 4.7);
    doc.text('GENERATION (kWh)', margin + 45, y + 4.7);
    doc.text('ANNUAL SHARE (%)', margin + 96, y + 4.7);
    doc.text('IN-PLANE IRRADIANCE (kWh/m2)', margin + contentWidth - 4, y + 4.7, { align: 'right' });
    y += 6.8;

    m.monthlyGeneration.forEach((row, idx) => {
      doc.setFillColor(...(idx % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
      doc.rect(margin, y, contentWidth, 6.3, 'F');
      doc.setDrawColor(...PDF_COLORS.BORDER);
      doc.line(margin, y + 6.3, margin + contentWidth, y + 6.3);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
      doc.text(pdfSafeText(row.month || `M${idx + 1}`), margin + 4, y + 4.4);

      doc.setFont('helvetica', 'normal');
      doc.text(`${formatPdfNumber(row.generationKwh, 0)} kWh`, margin + 45, y + 4.4);
      const sharePct = row.percentage ?? row.percentageOfAnnual;
      doc.text(
        sharePct != null ? `${formatPdfNumber(sharePct, 1)}%` : '--',
        margin + 96,
        y + 4.4
      );
      doc.text(
        row.irradianceKwhM2 != null && row.irradianceKwhM2 > 0
          ? `${formatPdfNumber(row.irradianceKwhM2, 1)} kWh/m2`
          : 'Not available',
        margin + contentWidth - 4,
        y + 4.4,
        { align: 'right' }
      );
      y += 6.3;
    });

    // Total Reconciliation Footer Row
    doc.setFillColor(238, 244, 250);
    doc.rect(margin, y, contentWidth, 7.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...PDF_COLORS.NAVY);
    doc.text('12-MONTH SUM / ANNUAL HEADLINE', margin + 4, y + 5);
    doc.text(
      `${formatPdfNumber(m.monthlySumKwh)} kWh sum vs ${formatPdfNumber(m.annualGenerationKwh)} kWh headline`,
      margin + 60,
      y + 5
    );
    y += 11;
  } else {
    y = drawCalloutBox(doc, margin, y, contentWidth, {
      title: 'Monthly Generation Breakdown Unavailable',
      body: 'No 12-month PVGIS array was attached to this record. Re-run the live Solar Potential assessment to populate monthly generation values.',
      borderColor: PDF_COLORS.GOLD,
    });
    y += 4;
  }

  // Data Sources & Freshness Callout
  const irrLabel =
    solarData.irradianceSource === 'PVGIS_LIVE'
      ? 'European Commission PVGIS v5.3 API (24h cached satellite climatology)'
      : solarData.irradianceSource === 'GEOGRAPHICAL_FALLBACK'
        ? 'Geographical Latitude Estimate Fallback (Live PVGIS API unreachable)'
        : 'PVGIS Solar Irradiation Model';
  const wxLabel =
    solarData.weatherSource === 'OPEN_METEO_LIVE'
      ? 'Open-Meteo Weather Service (30-min backend cache)'
      : solarData.weatherSource === 'REGIONAL_FALLBACK'
        ? 'Regional Standard Weather Fallback (25% cloud, 28 C — Open-Meteo unreachable)'
        : 'Open-Meteo Meteorological Integration';

  drawCalloutBox(doc, margin, y, contentWidth, {
    title: 'Data Sources, Freshness & Energy Calculation Model',
    body:
      `Irradiance Source: ${irrLabel}. Weather Source: ${wxLabel}. Assessment Timestamp: ${analysisDateText}. ` +
      `Formula: Annual Energy (kWh) = Annual Irradiance (kWh/m2) * System Capacity (kWp) * Weather Factor, where Weather Factor = 1 - ((Cloud Cover % / 100) * 0.25). Ambient temperature is reported for thermal context only and not separately derated in the PVGIS equation.`,
    borderColor: PDF_COLORS.NAVY,
  });

  // =========================================================================
  // PAGE 5 — FINANCIAL FEASIBILITY & ENVIRONMENTAL IMPACT
  // =========================================================================
  y = addCleanPage(doc, 22);
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '05',
    'Financial Feasibility & Environmental Impact',
    'Strict separation of calculated financial metrics, baseline model assumptions, and CEA grid carbon accounting'
  );

  const batteryNote =
    m.recommendedBatteryKwh > 0
      ? `${formatPdfNumber(m.recommendedBatteryKwh)} kWh LFP advisory (Battery hardware cost excluded from solar-only CapEx)`
      : 'Excluded from baseline solar-only CapEx (quote separately if hybrid storage required)';

  const financialRows = [
    ['Estimated Turnkey Installation Cost', formatPdfCurrency(m.installationCost), 'CALCULATED'],
    ['Estimated Year-1 Annual Utility Savings', `${formatPdfCurrency(m.annualSavings)} / year`, 'CALCULATED'],
    ['Simple Capital Payback Period', m.paybackYears !== null ? `${m.paybackYears.toFixed(1)} years` : 'Not available', 'CALCULATED'],
    [
      'Projected Year-1 Simple ROI',
      m.calculatedYear1Roi !== null ? `${m.calculatedYear1Roi.toFixed(1)}% per annum (pre-tax, flat tariff)` : 'Not available',
      'CALCULATED',
    ],
    [
      'Capital Cost Benchmark Rate',
      m.systemSizeKWp !== null && m.installationCost !== null && m.systemSizeKWp > 0
        ? `INR ${formatPdfNumber(Math.round(m.installationCost / m.systemSizeKWp))}/kWp benchmark (Turnkey solar EPC)`
        : 'INR 45,000 / kWp backend benchmark',
      'ASSUMPTION',
    ],
    [
      'Electricity Tariff Assumption',
      m.impliedTariff !== null
        ? `INR ${m.impliedTariff.toFixed(2)} / kWh flat grid offset (INR 8.00/kWh backend default)`
        : 'INR 8.00 / kWh benchmark',
      'ASSUMPTION',
    ],
    ['Government Subsidies / Tax Credits', 'INR 0 modeled (Verify applicable MNRE / state net-metering schemes)', 'ASSUMPTION'],
    ['Battery Storage Cost Impact', batteryNote, 'ASSUMPTION'],
  ];

  y = drawKeyValueTable(doc, margin, y, contentWidth, financialRows, 68, 7.6);
  y += 6;

  // Conservative Constant-Tariff Cashflow Milestone Table (no invented escalation/degradation)
  if (m.installationCost !== null && m.annualSavings !== null && m.annualSavings > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_COLORS.NAVY);
    doc.text('Cumulative Undiscounted Cashflow Horizon (Constant-Tariff Baseline)', margin, y);
    y += 2.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
    doc.text(
      'Note: Computed strictly using Year-1 Annual Savings without speculative tariff inflation or unmodeled O&M deductions.',
      margin,
      y + 3
    );
    y += 6;

    doc.setFillColor(...PDF_COLORS.NAVY);
    doc.rect(margin, y, contentWidth, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...PDF_COLORS.WHITE);
    doc.text('HORIZON', margin + 4, y + 4.7);
    doc.text('CUMULATIVE GROSS SAVINGS', margin + 46, y + 4.7);
    doc.text('NET POSITION VS CAPEX', margin + 106, y + 4.7);
    doc.text('STATUS', margin + contentWidth - 4, y + 4.7, { align: 'right' });
    y += 6.8;

    [1, 5, 10, 15, 20, 25].forEach((yr, idx) => {
      const cumSavings = Math.round(m.annualSavings * yr);
      const netPos = Math.round(cumSavings - m.installationCost);
      const isPositive = netPos >= 0;

      doc.setFillColor(...(idx % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
      doc.rect(margin, y, contentWidth, 6.6, 'F');
      doc.setDrawColor(...PDF_COLORS.BORDER);
      doc.line(margin, y + 6.6, margin + contentWidth, y + 6.6);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
      doc.text(`Year ${yr}`, margin + 4, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.text(formatPdfCurrency(cumSavings), margin + 46, y + 4.5);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...(isPositive ? PDF_COLORS.GREEN_DARK : PDF_COLORS.ROSE));
      doc.text(`${isPositive ? '+' : '-'}${formatPdfCurrency(Math.abs(netPos))}`, margin + 106, y + 4.5);

      doc.setFontSize(7);
      doc.setTextColor(...(isPositive ? PDF_COLORS.GREEN_DARK : PDF_COLORS.TEXT_SECONDARY));
      doc.text(isPositive ? 'NET SURPLUS' : 'AMORTIZING', margin + contentWidth - 4, y + 4.5, { align: 'right' });
      y += 6.6;
    });
    y += 7;
  }

  // Environmental Impact Section
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '06',
    'Environmental Impact & Emissions Accounting',
    'Verified grid displacement calculated strictly with documented CEA India emissions methodology'
  );

  const annualTonnes = m.carbonOffsetKg !== null ? (m.carbonOffsetKg / 1000).toFixed(2) : null;
  const lifetime25Tonnes = m.carbonOffsetKg !== null ? ((m.carbonOffsetKg * 25) / 1000).toFixed(1) : null;

  const envRows = [
    [
      'Estimated Annual CO2 Reduction',
      m.carbonOffsetKg !== null
        ? `${formatPdfNumber(m.carbonOffsetKg, 1)} kg CO2/year (${annualTonnes} metric tonnes/year)`
        : 'Not available',
      'CALCULATED',
    ],
    [
      'Documented Grid Emission Factor',
      `${m.carbonOffsetFactor} kg CO2 / kWh (CEA India grid CO2 baseline factor)`,
      'ASSUMPTION',
    ],
    [
      '25-Year Linear CO2 Displacement',
      lifetime25Tonnes !== null ? `${lifetime25Tonnes} metric tonnes CO2 (at constant Year-1 yield)` : 'Not available',
      'ESTIMATE',
    ],
    [
      'Equivalent Residential Consumption',
      m.homesPowered !== null ? `${m.homesPowered.toFixed(1)} homes (at 3,500 kWh/year residential benchmark)` : 'Not available',
      'ASSUMPTION',
    ],
  ];

  y = drawKeyValueTable(doc, margin, y, contentWidth, envRows, 68, 7.6);
  y += 4;
  drawCalloutBox(doc, margin, y, contentWidth, {
    title: 'Environmental Accounting Scope & Integrity Disclosure',
    body:
      'Carbon abatement is calculated directly as Annual Generation (kWh) * 0.82 kg CO2/kWh. ' +
      'Non-standardized equivalencies (such as speculative tree-planting counts or vehicle-mile offsets) are intentionally omitted because project-specific forestry/fleet parameters are not measured here.',
    borderColor: PDF_COLORS.GREEN,
  });

  // =========================================================================
  // PAGE 6 — BATTERY VALIDATION, ENGINEERING RULES & AI SOLAR ADVISOR
  // =========================================================================
  y = addCleanPage(doc, 22);
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '07',
    'Battery Storage & Deterministic Engineering Rules',
    'Rule-based technical evaluation separated clearly from optional AI advisory insights'
  );

  // Battery Validation Block
  const dailyGenAvg = m.annualGenerationKwh !== null ? Number((m.annualGenerationKwh / 365).toFixed(1)) : null;
  const baselineDailyLoad = Number((3500 / 365).toFixed(1)); // 9.6 kWh/day from 3,500 kWh/yr backend benchmark
  const batteryText =
    dailyGenAvg !== null
      ? m.recommendedBatteryKwh > 0
        ? `Explicitly stored battery sizing: ${formatPdfNumber(m.recommendedBatteryKwh)} kWh LFP. Modeled average solar generation is ${dailyGenAvg} kWh/day against a ${baselineDailyLoad} kWh/day residential benchmark (3,500 kWh/yr).`
        : `Modeled average solar generation (${dailyGenAvg} kWh/day) vs residential benchmark (${baselineDailyLoad} kWh/day): ${
            dailyGenAvg > baselineDailyLoad
              ? `Surplus daytime energy (~${(dailyGenAvg - baselineDailyLoad).toFixed(1)} kWh/day) supports hybrid LiFePO4 (LFP) storage consideration, subject to actual evening load metering. Exact kWh battery sizing is marked unverified until a site load profile audit is run in Analysis.`
              : 'Average generation does not exceed benchmark load; verify evening outage protection needs before sizing storage.'
          }`
      : 'Generation telemetry insufficient to validate battery storage capacity.';

  y = drawCalloutBox(doc, margin, y, contentWidth, {
    title: 'Battery Storage Sizing & Consumption Validation',
    body: batteryText,
    borderColor: PDF_COLORS.INDIGO,
  });
  y += 6;

  // Deterministic Engineering Recommendations
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.NAVY);
  doc.text('Deterministic Engineering Recommendations (Rule-Based Engine)', margin, y);
  y += 4.5;

  const recs = Array.isArray(solarData.recommendations) ? solarData.recommendations : [];
  if (recs.length === 0) {
    y = drawCalloutBox(doc, margin, y, contentWidth, {
      title: 'No Deterministic Threshold Rules Triggered',
      body: 'Current site telemetry did not trigger exception rules (Score > 90, Roof Utilization < 60%, Generation > Consumption, Cloud Cover > 60%, or Payback < 5 yrs).',
      borderColor: PDF_COLORS.TEXT_SECONDARY,
    });
    y += 5;
  } else {
    recs.slice(0, 5).forEach((rec) => {
      const reasonStr = `Basis: ${rec.reason || 'Not specified'} | Expected Benefit: ${
        rec.expectedBenefit || 'Evaluated from site metrics'
      }`;
      const mainStr = `${rec.recommendation || ''}`;
      const combined = pdfSafeText(`${mainStr} ${reasonStr}`);
      const lines = doc.splitTextToSize(combined, contentWidth - 10);
      const cardH = Math.max(16, 9 + lines.length * 3.7 + 2);

      if (y + cardH > pageHeight - 22) {
        y = addCleanPage(doc, 22);
      }

      doc.setFillColor(...PDF_COLORS.BG_LIGHT);
      doc.roundedRect(margin, y, contentWidth, cardH, 2, 2, 'F');
      doc.setDrawColor(...PDF_COLORS.BORDER);
      doc.roundedRect(margin, y, contentWidth, cardH, 2, 2, 'D');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...PDF_COLORS.NAVY);
      doc.text(pdfSafeText(`${rec.title || 'Engineering Rule'} (${rec.category || 'RULE'})`), margin + 4, y + 5.3);

      const imp = String(rec.impactLevel || 'STANDARD').toUpperCase();
      doc.setFontSize(7);
      doc.setTextColor(...(imp === 'HIGH' ? PDF_COLORS.ROSE : PDF_COLORS.BLUE));
      doc.text(`${imp} IMPACT`, margin + contentWidth - 4, y + 5.3, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
      doc.text(lines, margin + 4, y + 10);

      y += cardH + 3;
    });
    y += 3;
  }

  // AI Solar Advisor Section (Strictly Conditional & Labeled)
  if (y > pageHeight - 85) {
    y = addCleanPage(doc, 22);
  }
  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '08',
    'AI Solar Advisor (Separate Advisory Layer)',
    aiRecommendation
      ? `Source: ${aiRecommendation.advisorSource || 'AI Advisor'}${
          aiRecommendation.generatedAt ? ` • Generated ${formatPdfDateTime(aiRecommendation.generatedAt)}` : ''
        }`
      : 'Optional AI service output — omitted unless generated by user'
  );

  if (!aiRecommendation) {
    drawCalloutBox(doc, margin, y, contentWidth, {
      title: 'AI Solar Advisor Output Not Generated',
      body: 'No AI Solar Advisor response is attached to this report. All sections above contain deterministic engineering calculations and verified API data only.',
      borderColor: PDF_COLORS.TEXT_SECONDARY,
    });
  } else {
    if (validation.aiIsStale) {
      y = drawCalloutBox(doc, margin, y, contentWidth, {
        title: 'Stale Advisory Warning',
        body: `This AI advisory was generated for ${formatPdfNumber(
          aiRecommendation.annualGeneration
        )} kWh/yr, which differs from the active site calculation (${formatPdfNumber(
          m.annualGenerationKwh
        )} kWh/yr). Regenerate AI recommendations to align with current rooftop inputs.`,
        borderColor: PDF_COLORS.ROSE,
        fillColor: [254, 242, 242],
      });
      y += 4;
    }

    const aiBadgeW = (contentWidth - 9) / 4;
    const aiBadges = [
      { label: 'Feasibility', val: aiRecommendation.installationAssessment || 'N/A', accent: PDF_COLORS.GREEN },
      { label: 'Financials', val: aiRecommendation.financialAssessment || 'N/A', accent: PDF_COLORS.BLUE },
      { label: 'Storage Advice', val: aiRecommendation.batteryRecommendation || 'N/A', accent: PDF_COLORS.INDIGO },
      { label: 'Risk Profile', val: aiRecommendation.riskAssessment ? `${aiRecommendation.riskAssessment} Risk` : 'N/A', accent: PDF_COLORS.GOLD },
    ];
    aiBadges.forEach((b, i) =>
      drawKpiCard(doc, margin + i * (aiBadgeW + 3), y, aiBadgeW, 18.5, { label: b.label, value: b.val, accent: b.accent })
    );
    y += 22;

    if (aiRecommendation.executiveSummary) {
      y = drawCalloutBox(doc, margin, y, contentWidth, {
        title: 'AI Executive Advisory Summary',
        body: aiRecommendation.executiveSummary,
        borderColor: PDF_COLORS.INDIGO,
      });
      y += 4;
    }

    const aiList = Array.isArray(aiRecommendation.recommendations) ? aiRecommendation.recommendations : [];
    aiList.slice(0, 4).forEach((txt) => {
      const rLines = doc.splitTextToSize(pdfSafeText(`- ${txt}`), contentWidth - 6);
      const rH = rLines.length * 3.8 + 2;
      if (y + rH > pageHeight - 18) y = addCleanPage(doc, 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
      doc.text(rLines, margin + 2, y + 3.5);
      y += rH;
    });

    const planSteps = Array.isArray(aiRecommendation.actionPlan) ? aiRecommendation.actionPlan : [];
    if (planSteps.length > 0) {
      y += 3;
      if (y > pageHeight - 55) y = addCleanPage(doc, 22);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(...PDF_COLORS.NAVY);
      doc.text('Implementation Roadmap (AI Advisory)', margin, y);
      y += 4;

      planSteps.slice(0, 5).forEach((step, idx) => {
        const descLines = doc.splitTextToSize(pdfSafeText(step.description || ''), contentWidth - 16);
        const sH = Math.max(12, 7 + descLines.length * 3.5);
        if (y + sH > pageHeight - 16) y = addCleanPage(doc, 22);

        doc.setFillColor(...PDF_COLORS.BG_LIGHT);
        doc.roundedRect(margin, y, contentWidth, sH, 1.8, 1.8, 'F');
        doc.setFillColor(...PDF_COLORS.NAVY);
        doc.circle(margin + 5.5, y + 6, 3, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...PDF_COLORS.AMBER);
        doc.text(`${step.stepNumber || idx + 1}`, margin + 5.5, y + 7.1, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
        doc.text(
          pdfSafeText(`${step.title || `Phase ${idx + 1}`}${step.timeline ? ` (${step.timeline})` : ''}`),
          margin + 11,
          y + 5.2
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.3);
        doc.setTextColor(...PDF_COLORS.TEXT_SECONDARY);
        doc.text(descLines, margin + 11, y + 9.5);
        y += sH + 2.2;
      });
    }
  }

  // Final pass: Stamp consistent headers & accurate "Page X of Y" footers on every page
  applyRunningHeadersAndFooters(doc, {
    reportId,
    generatedAt: generatedDateText,
    locationLabel: locationInfo.shortLocation,
    skipCoverPageHeader: true,
  });

  const filename = `SolarScope-Solar-Assessment-Report-${reportId}.pdf`;
  return exportPdfArtifact(doc, filename, reportId, Boolean(extraContext?.autoSave));
};

export const downloadSolarPotentialReport = async (
  solarData,
  userInfo = null,
  aiRecommendation = null,
  language = null,
  extraContext = null
) => {
  return generateSolarPotentialReportPdf(solarData, userInfo, aiRecommendation, language, {
    ...(extraContext || {}),
    autoSave: true,
  });
};

/**
 * Builds Multi-Page Rooftop Analysis & 10-Day Forecast PDF (returns { doc, filename, reportId, base64, byteLength }).
 */
export const generateAnalysisReportPdf = async (analysis, forecastData = null, language = null, extraContext = null) => {
  if (!analysis) return null;
  const lang = language || localStorage.getItem('solarscope.language') || 'en';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const customer = resolveAuthenticatedCustomer(extraContext?.userInfo || null);
  const rawLat = analysis.latitude;
  const rawLng = analysis.longitude;
  const locationInfo = resolveLocationDisplay(analysis.location || analysis.locationName, rawLat, rawLng);
  const reportId = generateReportId('AN', analysis.id || null);
  const generatedNow = new Date();
  const generatedDateText = formatPdfDateTime(generatedNow);
  const analysisDateText = analysis.createdAt ? formatPdfDateTime(analysis.createdAt) : 'Current session';

  const poly = parsePolygonCoordinates(analysis.polygonCoordinates || extraContext?.polygonCoordinates);
  const obstacles = Array.isArray(analysis.obstacles) ? analysis.obstacles : extraContext?.obstacles || [];
  const polyMetrics = poly.length >= 3 ? calculatePolygonMetrics(poly, obstacles) : null;

  const panelCount = analysis.panels ?? analysis.estimatedPanels ?? analysis.panelCount ?? null;
  const usableArea =
    analysis.usableArea ?? (panelCount !== null ? Number((Number(panelCount) * 2.5).toFixed(1)) : null);
  const sysSize =
    analysis.systemSize ?? (panelCount !== null ? Number((Number(panelCount) * 0.4).toFixed(1)) : null);
  const annualGen =
    analysis.yearlyGeneration ??
    analysis.annualGeneration ??
    (analysis.monthlyGeneration != null ? Math.round(Number(analysis.monthlyGeneration) * 12) : null);
  const monthlyGen =
    analysis.monthlyGeneration ?? (annualGen !== null ? Math.round(annualGen / 12) : null);
  const cost = analysis.installationCost ?? null;
  const savings =
    analysis.yearlySavings ??
    analysis.annualSavings ??
    (annualGen !== null ? Math.round(annualGen * 8.5) : null);
  const payback =
    analysis.paybackPeriod ?? (cost > 0 && savings > 0 ? Number((cost / savings).toFixed(1)) : null);
  const roi =
    analysis.roi ?? (cost > 0 && savings > 0 ? Number(((savings / cost) * 100).toFixed(1)) : null);
  const co2 =
    analysis.co2Reduction ?? (annualGen !== null ? Math.round(annualGen * 0.82) : null);
  const batteryCap = analysis.recommendedBatteryCapacity ?? analysis.batteryRecommendation ?? null;
  const costPerKw = sysSize > 0 && cost > 0 ? Math.round(cost / sysSize) : getCostPerKw(sysSize || 0);

  const satelliteSnapshot = await fetchGoogleSatelliteSnapshot({
    latitude: rawLat,
    longitude: rawLng,
    polygonCoordinates: poly,
    obstacles,
  });

  // PAGE 1: Executive Cover & Technical Overview
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.rect(0, 0, pageWidth, 62, 'F');
  doc.setFillColor(...PDF_COLORS.GOLD);
  doc.rect(0, 62, pageWidth, 2, 'F');

  drawSolarScopeLogo(doc, margin + 5, 18, 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('SOLARSCOPE', margin + 13, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text('ROOFTOP SYSTEM & FINANCIAL FEASIBILITY REPORT', margin + 13, 22.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('Rooftop Solar System Analysis Report', margin, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfSafeText(`${locationInfo.shortLocation} • ${locationInfo.coordsText}`), margin, 46);
  drawStatusChip(doc, margin, 50.5, `Report ID: ${reportId} | LANG: ${String(lang).toUpperCase()}`, 'success');

  let y = 70;
  if (satelliteSnapshot || poly.length >= 3) {
    if (satelliteSnapshot) {
      doc.setFillColor(...PDF_COLORS.WHITE);
      doc.roundedRect(margin, y, contentWidth, 52, 2, 2, 'F');
      doc.setDrawColor(...PDF_COLORS.BORDER);
      doc.roundedRect(margin, y, contentWidth, 52, 2, 2, 'D');
      try {
        const imgFmt = satelliteSnapshot.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
        doc.addImage(satelliteSnapshot, imgFmt, margin + 2, y + 2, contentWidth - 4, 48);
      } catch {
        drawRooftopVectorBlueprint(doc, margin, y, contentWidth, 52, { polygonCoordinates: poly, obstacles });
      }
    } else {
      drawRooftopVectorBlueprint(doc, margin, y, contentWidth, 52, {
        polygonCoordinates: poly,
        obstacles,
        title: 'Geodesic Rooftop Boundary & Exclusion Schematic',
      });
    }
    y += 57;
  }

  y = drawSectionHeader(
    doc,
    margin,
    y,
    contentWidth,
    '01',
    'Customer, Site & Performance Summary',
    `Authenticated Account: ${customer.fullName} (${customer.email})`
  );

  const analysisRows = [
    ['Customer Name', customer.fullName],
    ['Account Email', customer.email],
    ['Project Location', locationInfo.addressText],
    ['Coordinates', locationInfo.coordsText],
    ['Analysis Date / Generated', `${analysisDateText} | Exported ${generatedDateText}`],
    [
      'Measured Roof Area',
      analysis.roofArea != null
        ? `${formatPdfNumber(analysis.roofArea, 1)} m2${
            polyMetrics?.obstacleAreaM2 > 0
              ? ` (Gross ${formatPdfNumber(polyMetrics.grossAreaM2, 1)} m2 - ${formatPdfNumber(polyMetrics.obstacleAreaM2, 1)} m2 obs)`
              : ''
          }`
        : 'Not available',
    ],
    ['Usable Array Footprint', usableArea !== null ? `${formatPdfNumber(usableArea, 1)} m2` : 'Not available'],
    ['System Capacity & Panels', sysSize !== null ? `${formatPdfNumber(sysSize, 1)} kWp (${formatPdfNumber(panelCount)} x 400W)` : 'Not available'],
    ['Estimated Monthly / Annual Yield', annualGen !== null ? `${formatPdfNumber(monthlyGen)} kWh/mo | ${formatPdfNumber(annualGen)} kWh/yr` : 'Not available'],
    ['Weather Adjustment Factor', analysis.weatherAdjustmentPercent != null ? `${analysis.weatherAdjustmentPercent > 0 ? '+' : ''}${analysis.weatherAdjustmentPercent}%` : 'Not modeled'],
    ['Installation CapEx (MNRE Tier)', cost !== null ? `${formatPdfCurrency(cost)} (~INR ${formatPdfNumber(costPerKw)}/kWp)` : 'Not available', 'ASSUMPTION'],
    ['Year-1 Utility Savings & Tariff', savings !== null ? `${formatPdfCurrency(savings)}/yr (@ INR 8.50/kWh benchmark)` : 'Not available', 'ASSUMPTION'],
    ['Simple Payback & Year-1 ROI', payback !== null ? `${payback} years | ${roi !== null ? `${roi}% ROI` : 'ROI N/A'}` : 'Not available'],
    ['Annual CO2 Reduction', co2 !== null ? `${formatPdfNumber(co2)} kg CO2/year (@ 0.82 kg CO2/kWh)` : 'Not available'],
    ['Battery Storage Sizing', batteryCap ? `${formatPdfNumber(batteryCap)} kWh LFP` : 'Not sized (configure in Battery Planner)'],
  ];

  drawKeyValueTable(doc, margin, y, contentWidth, analysisRows, 62, 7.2);

  // PAGE 2: 10-Day Solar Forecast & Battery Dynamics (only when forecast items exist — zero fabricated numbers!)
  const items = forecastData?.forecast || analysis?.forecast || [];
  if (Array.isArray(items) && items.length > 0) {
    let y2 = addCleanPage(doc, 22);
    y2 = drawSectionHeader(
      doc,
      margin,
      y2,
      contentWidth,
      '02',
      '10-Day Solar Energy & Weather Forecast',
      'Derived directly from the active forecast payload (no synthetic efficiency overrides)'
    );

    const totalGen = items.reduce((sum, d) => sum + Number(d.predictedGeneration || 0), 0);
    const totalSav = items.reduce((sum, d) => sum + Number(d.predictedSavings || 0), 0);
    const avgGen = items.length > 0 ? totalGen / items.length : 0;
    const avgCloud =
      items.some((d) => d.cloudCover != null)
        ? items.reduce((sum, d) => sum + Number(d.cloudCover || 0), 0) / items.length
        : null;

    const fGap = 3;
    const fW = (contentWidth - fGap * 3) / 4;
    const fCards = [
      { label: '10-Day Forecast Gen', value: `${formatPdfNumber(totalGen, 1)} kWh`, accent: PDF_COLORS.GOLD },
      { label: 'Daily Average Yield', value: `${formatPdfNumber(avgGen, 1)} kWh/d`, accent: PDF_COLORS.BLUE },
      { label: '10-Day Forecast Savings', value: formatPdfCurrency(totalSav), accent: PDF_COLORS.GREEN },
      {
        label: 'Mean Forecast Cloud',
        value: avgCloud !== null ? `${Math.round(avgCloud)}%` : 'Not available',
        accent: PDF_COLORS.INDIGO,
      },
    ];
    fCards.forEach((c, i) => drawKpiCard(doc, margin + i * (fW + fGap), y2, fW, 20, c));
    y2 += 25;

    doc.setFillColor(...PDF_COLORS.NAVY);
    doc.rect(margin, y2, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(...PDF_COLORS.WHITE);
    doc.text('DATE', margin + 3, y2 + 4.8);
    doc.text('CONDITION', margin + 28, y2 + 4.8);
    doc.text('TEMP', margin + 68, y2 + 4.8);
    doc.text('CLOUD %', margin + 88, y2 + 4.8);
    doc.text('SUNSHINE', margin + 110, y2 + 4.8);
    doc.text('PREDICTED kWh', margin + 135, y2 + 4.8);
    doc.text('SAVINGS', margin + contentWidth - 3, y2 + 4.8, { align: 'right' });
    y2 += 7;

    items.forEach((item, index) => {
      if (y2 > pageHeight - 25) {
        y2 = addCleanPage(doc, 22);
      }
      doc.setFillColor(...(index % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
      doc.rect(margin, y2, contentWidth, 6.8, 'F');
      doc.setDrawColor(...PDF_COLORS.BORDER);
      doc.line(margin, y2 + 6.8, margin + contentWidth, y2 + 6.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
      doc.text(pdfSafeText(item.date || '-'), margin + 3, y2 + 4.7);
      doc.text(pdfSafeText(item.weather || '-').slice(0, 22), margin + 28, y2 + 4.7);
      doc.text(`${item.temperature != null ? item.temperature : '--'} C`, margin + 68, y2 + 4.7);
      doc.text(`${item.cloudCover != null ? Math.round(item.cloudCover) : '--'}%`, margin + 88, y2 + 4.7);
      doc.text(`${item.sunshineHours != null ? item.sunshineHours : '--'} h`, margin + 110, y2 + 4.7);
      doc.setFont('helvetica', 'bold');
      doc.text(`${item.predictedGeneration != null ? Number(item.predictedGeneration).toFixed(1) : '--'}`, margin + 135, y2 + 4.7);
      doc.setTextColor(...PDF_COLORS.GREEN_DARK);
      doc.text(
        `${item.predictedSavings != null ? `INR ${Math.round(Number(item.predictedSavings))}` : '--'}`,
        margin + contentWidth - 3,
        y2 + 4.7,
        { align: 'right' }
      );
      y2 += 6.8;
    });
  }

  applyRunningHeadersAndFooters(doc, {
    reportId,
    generatedAt: generatedDateText,
    locationLabel: `${locationInfo.shortLocation} • Customer: ${customer.fullName}`,
    skipCoverPageHeader: true,
  });

  const filename = `SolarScope-Solar-Assessment-Report-${reportId}.pdf`;
  return exportPdfArtifact(doc, filename, reportId, Boolean(extraContext?.autoSave));
};

export const downloadAnalysisReport = async (analysis, forecastData = null, language = null, extraContext = null) => {
  return generateAnalysisReportPdf(analysis, forecastData, language, {
    ...(extraContext || {}),
    autoSave: true,
  });
};

/**
 * Upgraded Panel Placement Optimization Engineering PDF with scaled vector panel layout plot,
 * obstacle clearance metrics, and multi-mode comparison table.
 */
export const downloadPanelOptimizationReport = (layout, rooftopInfo = null, dimensions = null, comparisons = []) => {
  if (!layout) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const customer = resolveAuthenticatedCustomer(null);
  const rawLat = rooftopInfo?.latitude;
  const rawLng = rooftopInfo?.longitude;
  const locationInfo = resolveLocationDisplay(
    rooftopInfo?.address || rooftopInfo?.location || rooftopInfo?.locationName,
    rawLat,
    rawLng
  );
  const reportId = generateReportId('OP', layout.id || null);
  const generatedNow = new Date();
  const generatedDateText = formatPdfDateTime(generatedNow);

  const poly = parsePolygonCoordinates(rooftopInfo?.polygonCoordinates || rooftopInfo?.polygonCoordinatesJson);
  const obstacles = Array.isArray(rooftopInfo?.obstacles) ? rooftopInfo.obstacles : [];
  const polyMetrics = poly.length >= 3 ? calculatePolygonMetrics(poly, obstacles) : null;
  const netRoofArea =
    polyMetrics?.obstacleAreaM2 > 0
      ? polyMetrics.netAreaM2
      : layout.roofArea || rooftopInfo?.roofArea || 0;

  // PAGE 1: Header & Layout Vector Schematic
  doc.setFillColor(...PDF_COLORS.NAVY);
  doc.rect(0, 0, pageWidth, 48, 'F');
  doc.setFillColor(...PDF_COLORS.GOLD);
  doc.rect(0, 48, pageWidth, 2, 'F');

  drawSolarScopeLogo(doc, margin + 5, 16, 4.8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...PDF_COLORS.WHITE);
  doc.text('Rooftop Panel Placement Engineering Report', margin + 13, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.AMBER);
  doc.text(
    pdfSafeText(`Customer: ${customer.fullName} | ${locationInfo.shortLocation} | Mode: ${layout.title || layout.mode || 'BALANCED'}`),
    margin + 13,
    25
  );
  drawStatusChip(doc, margin + 13, 31, `Report ID: ${reportId}`, 'success');

  let y = 55;
  const kW = (contentWidth - 9) / 4;
  [
    { label: 'Layout Strategy', value: layout.title || layout.mode || 'OPTIMAL', accent: PDF_COLORS.GREEN },
    { label: 'Panel Count', value: `${layout.panelCount || 0} Modules`, accent: PDF_COLORS.NAVY },
    { label: 'System Capacity', value: `${Number(layout.systemCapacityKw || 0).toFixed(2)} kWp`, accent: PDF_COLORS.BLUE },
    { label: 'Optimization Score', value: `${layout.optimizationScore || 0} / 100`, accent: PDF_COLORS.GOLD },
  ].forEach((b, idx) => drawKpiCard(doc, margin + idx * (kW + 3), y, kW, 19, b));
  y += 24;

  // Scaled Vector Array Blueprint (Roof + Obstacles + Placed Panels)
  drawRooftopVectorBlueprint(doc, margin, y, contentWidth, 72, {
    polygonCoordinates: poly,
    obstacles,
    panels: layout.panels || [],
    title: `CAD Panel Placement Plot — ${layout.panelCount || 0} Modules (${layout.mode || 'BALANCED'})`,
  });
  y += 77;

  const modLength = dimensions?.lengthMeters || 2.1;
  const modWidth = dimensions?.widthMeters || 1.1;
  const modPower = dimensions?.powerWatts || 550;
  const annualGen = layout.annualGenerationKwh || 0;
  const savings = Math.round(annualGen * 8.5);

  const specRows = [
    ['Customer / Email', `${customer.fullName} (${customer.email})`],
    ['Location & Coordinates', `${locationInfo.shortLocation} (${locationInfo.coordsText})`],
    [
      'Net Rooftop Area (Post-Obstacle)',
      polyMetrics?.obstacleAreaM2 > 0
        ? `${formatPdfNumber(netRoofArea, 1)} m2 (Gross ${formatPdfNumber(polyMetrics.grossAreaM2, 1)} m2 - ${formatPdfNumber(polyMetrics.obstacleAreaM2, 1)} m2 obs)`
        : `${formatPdfNumber(netRoofArea, 1)} m2`,
    ],
    ['Active Panel Surface & Utilization', `${formatPdfNumber(layout.usableArea || layout.usedArea || 0, 1)} m2 (${formatPdfNumber(layout.roofUtilizationPercent || 0, 1)}%)`],
    ['Module Dimensions & Rating', `${modPower} Wp Monocrystalline (${modLength}m x ${modWidth}m)`],
    ['Estimated Yield (Annual / Monthly)', `${formatPdfNumber(annualGen)} kWh/yr | ${formatPdfNumber(Math.round(annualGen / 12))} kWh/mo`],
    ['Estimated Value Savings (@ INR 8.5/kWh)', `${formatPdfCurrency(savings)} / year`, 'ASSUMPTION'],
    ['Annual CO2 Reduction (@ 0.82 kg/kWh)', `${formatPdfNumber(Math.round(annualGen * 0.82))} kg CO2 / year`],
    [
      'Setback & Inter-Row Rule',
      layout.mode === 'MAXIMUM_CAPACITY'
        ? '0.25 m minimal perimeter setback'
        : layout.mode === 'HIGH_EFFICIENCY'
          ? '0.80 m setback & 0.55 m inter-row pitch'
          : '0.50 m perimeter setback & 0.80 m service aisle',
      'ASSUMPTION',
    ],
  ];

  y = drawKeyValueTable(doc, margin, y, contentWidth, specRows, 68, 7.2);

  if (Array.isArray(comparisons) && comparisons.length > 0) {
    if (y > pageHeight - 55) y = addCleanPage(doc, 22);
    y += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_COLORS.NAVY);
    doc.text('Optimization Strategy Comparison', margin, y);
    y += 4;

    doc.setFillColor(...PDF_COLORS.NAVY);
    doc.rect(margin, y, contentWidth, 6.8, 'F');
    doc.setFontSize(7.2);
    doc.setTextColor(...PDF_COLORS.WHITE);
    doc.text('MODE', margin + 4, y + 4.7);
    doc.text('PANELS', margin + 62, y + 4.7);
    doc.text('CAPACITY (kWp)', margin + 88, y + 4.7);
    doc.text('UTILIZATION', margin + 122, y + 4.7);
    doc.text('ANNUAL GEN', margin + contentWidth - 4, y + 4.7, { align: 'right' });
    y += 6.8;

    comparisons.forEach((c, idx) => {
      const isCur = c.mode === layout.mode;
      doc.setFillColor(...(isCur ? [220, 252, 231] : idx % 2 === 0 ? PDF_COLORS.BG_LIGHT : PDF_COLORS.WHITE));
      doc.rect(margin, y, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', isCur ? 'bold' : 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...(isCur ? PDF_COLORS.GREEN_DARK : PDF_COLORS.TEXT_PRIMARY));
      doc.text(pdfSafeText(`${c.title || c.mode}${isCur ? ' (Active)' : ''}`), margin + 4, y + 4.5);
      doc.setTextColor(...PDF_COLORS.TEXT_PRIMARY);
      doc.text(`${c.panelCount || 0}`, margin + 62, y + 4.5);
      doc.text(`${Number(c.systemCapacityKw || 0).toFixed(1)} kWp`, margin + 88, y + 4.5);
      doc.text(`${Number(c.roofUtilizationPercent || 0).toFixed(1)}%`, margin + 122, y + 4.5);
      doc.text(`${formatPdfNumber(c.annualGenerationKwh || 0)} kWh`, margin + contentWidth - 4, y + 4.5, { align: 'right' });
      y += 6.5;
    });
  }

  applyRunningHeadersAndFooters(doc, {
    reportId,
    generatedAt: generatedDateText,
    locationLabel: locationInfo.shortLocation,
    skipCoverPageHeader: false,
  });

  doc.save(`SolarScope-Panel-Layout-${layout.mode || 'Optimal'}-${generatedNow.toISOString().slice(0, 10)}.pdf`);
};
