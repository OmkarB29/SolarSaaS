package com.mpc.email.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfTemplate;
import com.lowagie.text.pdf.PdfWriter;
import com.mpc.analysis.domain.Analysis;
import com.mpc.report.domain.Report;
import com.mpc.solar.web.dto.MonthlyGenerationDTO;
import com.mpc.solar.web.dto.SolarPotentialDTO;
import com.mpc.solar.web.dto.SolarRecommendationDTO;
import com.mpc.user.domain.User;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class PdfGenerationService {

    private static final Color NAVY = new Color(11, 20, 36);          // #0B1424
    private static final Color DEEP_NAVY = new Color(16, 30, 50);     // #101E32
    private static final Color GOLD = new Color(245, 166, 35);        // #F5A623
    private static final Color AMBER = new Color(255, 200, 87);       // #FFC857
    private static final Color GREEN = new Color(16, 185, 129);       // #10B981
    private static final Color GREEN_DARK = new Color(5, 150, 105);
    private static final Color BLUE = new Color(14, 165, 233);
    private static final Color INDIGO = new Color(79, 70, 229);
    private static final Color ROSE = new Color(225, 29, 72);
    private static final Color WHITE = Color.WHITE;
    private static final Color BG_LIGHT = new Color(245, 247, 251);   // #F5F7FB
    private static final Color TEXT_PRIMARY = new Color(23, 32, 51);  // #172033
    private static final Color TEXT_MUTED = new Color(100, 116, 139); // #64748B
    private static final Color BORDER = new Color(226, 232, 240);

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter
            .ofPattern("dd MMM yyyy, hh:mm a z")
            .withZone(ZoneId.of("Asia/Kolkata"));

    private final NumberFormat numberFormat = NumberFormat.getNumberInstance(new Locale("en", "IN"));
    private final ObjectMapper objectMapper = new ObjectMapper();

    public byte[] generateAnalysisPdf(Analysis analysis) {
        return generateAnalysisPdf(analysis, "en");
    }

    public byte[] generateAnalysisPdf(Analysis analysis, String language) {
        return generateAssessmentPdf(null, null, analysis, null, language, null, null);
    }

    public byte[] generateAssessmentPdf(User user,
                                        Report report,
                                        Analysis analysis,
                                        SolarPotentialDTO solarData,
                                        String language,
                                        String explicitReportId,
                                        String overrideCustomerName) {
        String lang = normalizeLanguage(language);
        String reportId = (explicitReportId != null && !explicitReportId.isBlank())
                ? explicitReportId.trim()
                : buildReportId(report != null ? report.getId() : (analysis != null ? analysis.getId() : null));

        Instant now = Instant.now();
        String generatedAtStr = DATE_FMT.format(now);
        Instant analysisAt = solarData != null && solarData.getAssessedAt() != null
                ? solarData.getAssessedAt()
                : (analysis != null && analysis.getCreatedAt() != null ? analysis.getCreatedAt() : now);
        String analysisAtStr = DATE_FMT.format(analysisAt);

        // Authenticated Customer Resolution (no hardcoded fallback names)
        String customerName = (overrideCustomerName != null && !overrideCustomerName.isBlank())
                ? overrideCustomerName.trim()
                : (user != null && user.getUsername() != null && !user.getUsername().isBlank()
                        ? user.getUsername().trim()
                        : "Not available");
        String customerEmail = (user != null && user.getEmail() != null && !user.getEmail().isBlank())
                ? user.getEmail().trim()
                : "Not available";

        String rawLocation = solarData != null && solarData.getAddress() != null && !solarData.getAddress().isBlank()
                ? solarData.getAddress()
                : (analysis != null ? analysis.getLocationName() : null);
        Double lat = solarData != null ? solarData.getLatitude() : (analysis != null ? analysis.getLatitude() : null);
        Double lng = solarData != null ? solarData.getLongitude() : (analysis != null ? analysis.getLongitude() : null);
        String coordsStr = formatCoords(lat, lng);
        boolean hasNamedAddress = isNamedAddress(rawLocation);
        String locationStr = hasNamedAddress
                ? rawLocation.trim()
                : ("Not available".equals(coordsStr) ? "Not available" : "Address unavailable (Site coordinates: " + coordsStr + ")");
        String shortLocation = hasNamedAddress
                ? rawLocation.trim()
                : ("Not available".equals(coordsStr) ? "Location not specified" : "Coordinates: " + coordsStr);

        String projectName = (report != null && report.getReportName() != null && !report.getReportName().isBlank())
                ? report.getReportName().trim()
                : (hasNamedAddress ? "Rooftop Solar — " + truncate(shortLocation, 44) : "Rooftop Solar Potential Assessment");

        // Unified Metrics Snapshot (preserving exact stored/backend figures)
        Double roofArea = pickDouble(solarData != null ? Double.valueOf(solarData.getRoofAreaM2()) : null, analysis != null ? analysis.getRoofArea() : null);
        Double usableArea = pickDouble(solarData != null ? Double.valueOf(solarData.getUsableAreaM2()) : null, analysis != null ? analysis.getUsableArea() : null);
        Integer panelCount = solarData != null && solarData.getEstimatedPanelCount() > 0
                ? Integer.valueOf(solarData.getEstimatedPanelCount())
                : (analysis != null ? analysis.getEstimatedPanels() : null);
        Double systemSize = pickDouble(solarData != null && solarData.getSystemSizeKWp() > 0 ? Double.valueOf(solarData.getSystemSizeKWp()) : null,
                analysis != null ? analysis.getSystemSize() : null);
        Double annualGen = pickDouble(solarData != null && solarData.getAnnualGenerationKwh() > 0 ? Double.valueOf(solarData.getAnnualGenerationKwh()) : null,
                analysis != null ? analysis.getAnnualGeneration() : null);
        Double monthlyGen = (analysis != null && analysis.getMonthlyGeneration() != null)
                ? analysis.getMonthlyGeneration()
                : (annualGen != null ? Double.valueOf(Math.round(annualGen / 12.0)) : null);
        Double annualSavings = pickDouble(solarData != null && solarData.getAnnualSavings() > 0 ? Double.valueOf(solarData.getAnnualSavings()) : null,
                analysis != null ? analysis.getAnnualSavings() : null);
        Double installCost = pickDouble(solarData != null && solarData.getInstallationCost() > 0 ? Double.valueOf(solarData.getInstallationCost()) : null,
                analysis != null ? analysis.getInstallationCost() : null);
        if ((installCost == null || installCost <= 0) && systemSize != null && systemSize > 0) {
            installCost = Double.valueOf(Math.round(systemSize * 45000.0));
        }
        Double payback = pickDouble(solarData != null && solarData.getPaybackYears() > 0 ? Double.valueOf(solarData.getPaybackYears()) : null,
                analysis != null ? analysis.getPaybackPeriod() : null);
        Double roi = (analysis != null && analysis.getRoi() != null && analysis.getRoi() > 0)
                ? analysis.getRoi()
                : (installCost != null && installCost > 0 && annualSavings != null ? Double.valueOf(round((annualSavings / installCost) * 100.0, 1)) : null);
        Double co2 = pickDouble(solarData != null && solarData.getCarbonOffsetKg() > 0 ? Double.valueOf(solarData.getCarbonOffsetKg()) : null,
                analysis != null ? analysis.getCo2Reduction() : null);

        Double panelWattage = (solarData != null && solarData.getPanelCapacityWatts() > 0)
                ? Double.valueOf(solarData.getPanelCapacityWatts())
                : (systemSize != null && panelCount != null && panelCount > 0 ? Double.valueOf(Math.round((systemSize * 1000.0) / panelCount)) : Double.valueOf(400.0));

        Double solarScore = (solarData != null && solarData.getSolarScore() > 0) ? Double.valueOf(solarData.getSolarScore()) : null;
        String solarQualityLabel = (solarData != null && solarData.getSolarQualityLabel() != null)
                ? solarData.getSolarQualityLabel()
                : (solarData != null ? "Solar Score Computed" : "Engineering Feasibility Snapshot");

        Double irradiance = (solarData != null && solarData.getAnnualIrradianceKwhM2() > 0) ? Double.valueOf(solarData.getAnnualIrradianceKwhM2()) : null;
        Double peakSunHours = (solarData != null && solarData.getPeakSunHours() > 0) ? Double.valueOf(solarData.getPeakSunHours()) : null;
        Double cloudCover = (solarData != null) ? Double.valueOf(solarData.getCloudCoverPercent()) : null;
        Double tempAvg = (solarData != null && solarData.getTemperatureAvg() != 0) ? Double.valueOf(solarData.getTemperatureAvg()) : null;
        Double weatherFactor = (solarData != null && solarData.getWeatherAdjustmentFactor() > 0)
                ? Double.valueOf(solarData.getWeatherAdjustmentFactor())
                : (analysis != null ? analysis.getWeatherAdjustment() : null);

        Double batteryRec = (analysis != null && analysis.getBatteryRecommendation() != null && analysis.getBatteryRecommendation() > 0)
                ? analysis.getBatteryRecommendation()
                : (solarData != null && solarData.getRecommendedBatteryKwh() > 0 ? Double.valueOf(solarData.getRecommendedBatteryKwh()) : null);

        List<MonthlyGenerationDTO> monthlyList = solarData != null && solarData.getMonthlyGeneration() != null
                ? solarData.getMonthlyGeneration()
                : List.of();
        Double homesPowered = (solarData != null && solarData.getHomesPowered() > 0)
                ? Double.valueOf(solarData.getHomesPowered())
                : (annualGen != null ? Double.valueOf(round(annualGen / 3500.0, 1)) : null);

        boolean isPartial = solarData == null || monthlyList.isEmpty()
                || "GEOGRAPHICAL_FALLBACK".equals(solarData.getIrradianceSource())
                || "REGIONAL_FALLBACK".equals(solarData.getWeatherSource());
        String reportStatus = isPartial ? "Partial (Linked Analysis Snapshot)" : "Completed";

        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document document = new Document(PageSize.A4, 36, 36, 56, 42);
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new SolarScopePageEvent(reportId, generatedAtStr, shortLocation));
            document.open();

            // Fonts
            Font h1Cover = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 21f, WHITE);
            Font subCover = FontFactory.getFont(FontFactory.HELVETICA, 10.5f, AMBER);
            Font sectionFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12.5f, TEXT_PRIMARY);
            Font subHeadFont = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, TEXT_MUTED);
            Font boldLabel = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, TEXT_MUTED);
            Font valFont = FontFactory.getFont(FontFactory.HELVETICA, 8.8f, TEXT_PRIMARY);
            Font boldValFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.8f, TEXT_PRIMARY);

            // =====================================================================
            // PAGE 1 — COVER PAGE & CUSTOMER / PROJECT DOSSIER
            // =====================================================================
            addCoverHero(document, writer, reportId, lang, shortLocation, reportStatus, h1Cover, subCover);

            if (solarData != null && solarData.getPolygonCoordinatesJson() != null && !solarData.getPolygonCoordinatesJson().isBlank()) {
                Image schematic = buildVectorPolygonSchematic(writer, solarData.getPolygonCoordinatesJson(), 523f, 150f);
                if (schematic != null) {
                    schematic.setSpacingAfter(12f);
                    document.add(schematic);
                }
            }

            Paragraph dossierHeading = new Paragraph("CUSTOMER & PROJECT DOCUMENTATION DOSSIER",
                    FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10, NAVY));
            dossierHeading.setSpacingBefore(6f);
            dossierHeading.setSpacingAfter(6f);
            document.add(dossierHeading);

            PdfPTable dossierTable = new PdfPTable(2);
            dossierTable.setWidthPercentage(100);
            dossierTable.setWidths(new float[]{1.1f, 2.2f});
            addStyledRow(dossierTable, "Customer Name / Username", customerName, boldLabel, boldValFont, 0);
            addStyledRow(dossierTable, "Account Email", customerEmail, boldLabel, valFont, 1);
            addStyledRow(dossierTable, "Project Name", projectName, boldLabel, boldValFont, 2);
            addStyledRow(dossierTable, "Project Location", locationStr, boldLabel, valFont, 3);
            addStyledRow(dossierTable, "Site Coordinates", coordsStr, boldLabel, valFont, 4);
            addStyledRow(dossierTable, "Report ID", reportId, boldLabel, boldValFont, 5);
            addStyledRow(dossierTable, "Generated Date & Time", generatedAtStr, boldLabel, valFont, 6);
            addStyledRow(dossierTable, "Analysis Timestamp", analysisAtStr, boldLabel, valFont, 7);
            addStyledRow(dossierTable, "Report Status", reportStatus, boldLabel, boldValFont, 8);
            document.add(dossierTable);

            // =====================================================================
            // PAGE 2 — EXECUTIVE SUMMARY & CROSS-METRIC AUDIT
            // =====================================================================
            document.newPage();
            addSectionTitle(document, "01", "Executive Summary",
                    "Verified system sizing, energy output, financial feasibility, and cross-metric validation audit",
                    sectionFont, subHeadFont);

            PdfPTable kpiGrid = new PdfPTable(3);
            kpiGrid.setWidthPercentage(100);
            kpiGrid.setSpacingAfter(10f);
            addKpiCell(kpiGrid, "SOLAR POTENTIAL SCORE",
                    solarScore != null ? round(solarScore, 1) + " / 100" : "Not linked",
                    solarQualityLabel, GOLD);
            addKpiCell(kpiGrid, "MEASURED ROOF AREA",
                    roofArea != null ? fmt(roofArea, 1) + " m2" : "Not available",
                    usableArea != null ? "Usable: " + fmt(usableArea, 1) + " m2" : "Boundary measurement", NAVY);
            addKpiCell(kpiGrid, "SYSTEM CAPACITY",
                    systemSize != null ? fmt(systemSize, 2) + " kWp" : "Not available",
                    panelCount != null ? panelCount + " x " + Math.round(panelWattage) + " Wp modules" : "Array rating", BLUE);
            addKpiCell(kpiGrid, "ESTIMATED PANEL COUNT",
                    panelCount != null ? fmt(panelCount, 0) + " modules" : "Not available",
                    Math.round(panelWattage) + "W Monocrystalline", GREEN);
            addKpiCell(kpiGrid, "ANNUAL GENERATION",
                    annualGen != null ? fmt(annualGen, 0) + " kWh" : "Not available",
                    monthlyGen != null ? "Avg ~" + fmt(monthlyGen, 0) + " kWh / month" : "Yield unavailable", GOLD);
            addKpiCell(kpiGrid, "ANNUAL SAVINGS",
                    annualSavings != null ? "INR " + fmt(annualSavings, 0) : "Not available",
                    "Benchmark grid offset", GREEN_DARK);
            addKpiCell(kpiGrid, "PAYBACK PERIOD",
                    payback != null ? fmt(payback, 1) + " years" : "Not available",
                    installCost != null ? "CapEx INR " + fmt(installCost, 0) : "Capital cost", BLUE);
            addKpiCell(kpiGrid, "PROJECTED YEAR-1 ROI",
                    roi != null ? fmt(roi, 1) + " %" : "Not available",
                    "Simple pre-tax return", INDIGO);
            addKpiCell(kpiGrid, "ANNUAL CO2 REDUCTION",
                    co2 != null ? fmt(co2, 0) + " kg CO2" : "Not available",
                    "CEA factor: 0.82 kg CO2/kWh", GREEN);
            document.add(kpiGrid);

            addCalloutCard(document,
                    "Executive Engineering Conclusion (Derived From Stored Telemetry)",
                    buildExecutiveConclusion(solarScore, roofArea, usableArea, systemSize, panelCount, annualGen, annualSavings, payback, roi),
                    GREEN);

            Paragraph auditTitle = new Paragraph("Data Accuracy & Cross-Metric Validation Audit",
                    FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10.5f, NAVY));
            auditTitle.setSpacingBefore(10f);
            auditTitle.setSpacingAfter(5f);
            document.add(auditTitle);

            PdfPTable auditTable = new PdfPTable(4);
            auditTable.setWidthPercentage(100);
            auditTable.setWidths(new float[]{1.4f, 1.5f, 1.2f, 0.7f});
            addTableHeaderRow(auditTable, new String[]{"VERIFICATION CHECK", "EXPECTED FORMULA", "REPORTED VALUE", "STATUS"});
            addAuditChecks(auditTable, panelCount, panelWattage, systemSize, annualGen, monthlyList, annualSavings, installCost, payback, co2);
            document.add(auditTable);

            // =====================================================================
            // PAGE 3 — ROOFTOP TECHNICAL & ENERGY GENERATION ANALYSIS
            // =====================================================================
            document.newPage();
            addSectionTitle(document, "02", "Rooftop Technical & Energy Generation Analysis",
                    "PVGIS solar irradiation, meteorological inputs, rooftop geometry, and monthly generation",
                    sectionFont, subHeadFont);

            PdfPTable wxGrid = new PdfPTable(4);
            wxGrid.setWidthPercentage(100);
            wxGrid.setSpacingAfter(10f);
            addKpiCell(wxGrid, "ANNUAL IRRADIANCE",
                    irradiance != null ? fmt(irradiance, 0) + " kWh/m2" : "Not linked",
                    solarData != null && solarData.getIrradianceSource() != null ? solarData.getIrradianceSource() : "PVGIS model", GOLD);
            addKpiCell(wxGrid, "PEAK SUN HOURS",
                    peakSunHours != null ? fmt(peakSunHours, 2) + " hrs/d" : "Not linked",
                    "Daily average insolation", AMBER);
            addKpiCell(wxGrid, "CLOUD & AMBIENT TEMP",
                    cloudCover != null ? fmt(cloudCover, 1) + "% cloud" : "Not linked",
                    tempAvg != null ? "Temp: " + fmt(tempAvg, 1) + " C" : "Open-Meteo data", BLUE);
            addKpiCell(wxGrid, "WEATHER ADJUSTMENT",
                    weatherFactor != null ? String.valueOf(weatherFactor) : "Not specified",
                    solarData != null && solarData.getWeatherSource() != null ? solarData.getWeatherSource() : "Microclimate factor", GREEN);
            document.add(wxGrid);

            if (!monthlyList.isEmpty()) {
                Image chartImg = buildVectorMonthlyChart(writer, monthlyList, 523f, 155f);
                if (chartImg != null) {
                    chartImg.setSpacingAfter(8f);
                    document.add(chartImg);
                }

                PdfPTable monthTable = new PdfPTable(4);
                monthTable.setWidthPercentage(100);
                monthTable.setWidths(new float[]{1f, 1.3f, 1.2f, 1.5f});
                addTableHeaderRow(monthTable, new String[]{"MONTH", "GENERATION (kWh)", "ANNUAL SHARE (%)", "IRRADIANCE (kWh/m2)"});
                for (int i = 0; i < monthlyList.size(); i++) {
                    MonthlyGenerationDTO m = monthlyList.get(i);
                    add4ColRow(monthTable,
                            m.getMonth(),
                            fmt(m.getGenerationKwh(), 0) + " kWh",
                            fmt(m.getPercentage(), 1) + "%",
                            m.getIrradianceKwhM2() > 0 ? fmt(m.getIrradianceKwhM2(), 1) + " kWh/m2" : "Not available",
                            i);
                }
                document.add(monthTable);
            } else {
                addCalloutCard(document,
                        "Monthly Solar Breakdown Unavailable on Saved Analysis Record",
                        "No 12-month PVGIS array was attached to this standalone Analysis snapshot. Average monthly generation is reported at "
                                + (monthlyGen != null ? fmt(monthlyGen, 0) + " kWh/month" : "Not available")
                                + " alongside annual generation of " + (annualGen != null ? fmt(annualGen, 0) + " kWh/year" : "Not available") + ".",
                        GOLD);
            }

            // =====================================================================
            // PAGE 4 — FINANCIAL FEASIBILITY & ENVIRONMENTAL IMPACT
            // =====================================================================
            document.newPage();
            addSectionTitle(document, "03", "Financial Feasibility & Environmental Impact",
                    "Strict separation of calculated metrics, model assumptions, and CEA India carbon abatement accounting",
                    sectionFont, subHeadFont);

            PdfPTable finTable = new PdfPTable(2);
            finTable.setWidthPercentage(100);
            finTable.setWidths(new float[]{1.35f, 1.85f});
            finTable.setSpacingAfter(10f);
            double impliedTariff = (annualSavings != null && annualGen != null && annualGen > 0) ? round(annualSavings / annualGen, 2) : 8.0;
            double capexPerKw = (installCost != null && systemSize != null && systemSize > 0) ? Math.round(installCost / systemSize) : 45000.0;

            addStyledRow(finTable, "Estimated Turnkey Installation Cost [CALCULATED]", installCost != null ? "INR " + fmt(installCost, 0) : "Not available", boldLabel, boldValFont, 0);
            addStyledRow(finTable, "Estimated Annual Savings [CALCULATED]", annualSavings != null ? "INR " + fmt(annualSavings, 0) + " / year" : "Not available", boldLabel, boldValFont, 1);
            addStyledRow(finTable, "Simple Payback Period [CALCULATED]", payback != null ? fmt(payback, 1) + " years" : "Not available", boldLabel, boldValFont, 2);
            addStyledRow(finTable, "Projected Year-1 ROI [CALCULATED]", roi != null ? fmt(roi, 1) + "%" : "Not available", boldLabel, boldValFont, 3);
            addStyledRow(finTable, "Capital Benchmark Rate [ASSUMPTION]", "INR " + fmt(capexPerKw, 0) + " / kWp turnkey solar", boldLabel, valFont, 4);
            addStyledRow(finTable, "Electricity Tariff Basis [ASSUMPTION]", "INR " + impliedTariff + " / kWh grid offset (no subsidies modeled)", boldLabel, valFont, 5);
            addStyledRow(finTable, "Annual CO2 Displacement [CALCULATED]", co2 != null ? fmt(co2, 0) + " kg CO2 / year (" + round(co2 / 1000.0, 2) + " tonnes)" : "Not available", boldLabel, boldValFont, 6);
            addStyledRow(finTable, "CEA Grid Emission Factor [ASSUMPTION]", "0.82 kg CO2 / kWh", boldLabel, valFont, 7);
            addStyledRow(finTable, "Equivalent Homes Powered [ASSUMPTION]", homesPowered != null ? fmt(homesPowered, 1) + " homes (3,500 kWh/yr basis)" : "Not available", boldLabel, valFont, 8);
            document.add(finTable);

            if (installCost != null && installCost > 0 && annualSavings != null && annualSavings > 0) {
                Paragraph cfHeading = new Paragraph("Cumulative Undiscounted Cashflow Horizon (Constant-Tariff Baseline)",
                        FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10, NAVY));
                cfHeading.setSpacingAfter(4f);
                document.add(cfHeading);

                PdfPTable cfTable = new PdfPTable(4);
                cfTable.setWidthPercentage(100);
                cfTable.setWidths(new float[]{0.8f, 1.4f, 1.4f, 0.9f});
                addTableHeaderRow(cfTable, new String[]{"HORIZON", "CUMULATIVE SAVINGS", "NET VS CAPEX", "STATUS"});
                int[] years = {1, 5, 10, 15, 20, 25};
                for (int i = 0; i < years.length; i++) {
                    int yr = years[i];
                    double cum = Math.round(annualSavings * yr);
                    double net = Math.round(cum - installCost);
                    add4ColRow(cfTable,
                            "Year " + yr,
                            "INR " + fmt(cum, 0),
                            (net >= 0 ? "+" : "-") + "INR " + fmt(Math.abs(net), 0),
                            net >= 0 ? "NET SURPLUS" : "AMORTIZING",
                            i);
                }
                document.add(cfTable);
            }

            // =====================================================================
            // PAGE 5 — BATTERY STORAGE & ENGINEERING RECOMMENDATIONS
            // =====================================================================
            document.newPage();
            addSectionTitle(document, "04", "Battery Storage & Engineering Recommendations",
                    "Deterministic threshold checks and storage sizing validation anchored to site telemetry",
                    sectionFont, subHeadFont);

            double dailyGen = annualGen != null ? round(annualGen / 365.0, 1) : 0.0;
            String batterySummary = batteryRec != null && batteryRec > 0
                    ? "Stored battery sizing: " + fmt(batteryRec, 1) + " kWh LiFePO4 (LFP). Modeled average generation is "
                        + dailyGen + " kWh/day against the 9.6 kWh/day (3,500 kWh/yr) baseline benchmark."
                    : "Modeled average solar generation is " + dailyGen
                        + " kWh/day. Explicit battery kWh sizing requires a site evening-load profile audit in SolarScope Analysis.";
            addCalloutCard(document, "Battery Storage Feasibility & Validation", batterySummary, INDIGO);

            List<SolarRecommendationDTO> recs = evaluateEngineeringRules(solarScore, roofArea, usableArea, annualGen, cloudCover, payback);
            if (recs.isEmpty()) {
                addCalloutCard(document,
                        "Deterministic Engineering Rules",
                        "No threshold alerts triggered from the stored telemetry snapshot. Review layout pitch, inverter MPPT stringing, and rooftop shading clearance during installation.",
                        GOLD);
            } else {
                for (SolarRecommendationDTO rec : recs) {
                    Paragraph sp = new Paragraph(" ");
                    sp.setSpacingAfter(2f);
                    document.add(sp);
                    addCalloutCard(document,
                            rec.getTitle() + " [" + rec.getCategory() + " • " + rec.getImpactLevel() + " IMPACT]",
                            rec.getRecommendation() + " Basis: " + rec.getReason() + " Benefit: " + rec.getExpectedBenefit(),
                            "HIGH".equalsIgnoreCase(rec.getImpactLevel()) ? GOLD : BLUE);
                }
            }

            document.close();
            return out.toByteArray();
        } catch (Exception e) {
            throw new RuntimeException("Failed to generate SolarScope PDF report: " + e.getMessage(), e);
        }
    }

    private void addCoverHero(Document document,
                              PdfWriter writer,
                              String reportId,
                              String lang,
                              String shortLocation,
                              String reportStatus,
                              Font h1Font,
                              Font subFont) throws Exception {
        PdfPTable hero = new PdfPTable(1);
        hero.setWidthPercentage(100);
        hero.setSpacingAfter(14f);

        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(NAVY);
        cell.setPadding(22f);
        cell.setBorderWidthBottom(3f);
        cell.setBorderColorBottom(GOLD);
        cell.setBorderColorTop(NAVY);
        cell.setBorderColorLeft(NAVY);
        cell.setBorderColorRight(NAVY);

        // Vector emblem + top label row
        PdfPTable brandRow = new PdfPTable(2);
        brandRow.setWidthPercentage(100);
        brandRow.setWidths(new float[]{1.6f, 1.4f});

        PdfPCell leftBrand = new PdfPCell();
        leftBrand.setBorder(Rectangle.NO_BORDER);
        leftBrand.setBackgroundColor(NAVY);
        PdfPTable logoAndName = new PdfPTable(2);
        logoAndName.setWidths(new float[]{0.25f, 1.75f});
        logoAndName.setWidthPercentage(100);

        Image logoImg = buildVectorLogo(writer, 22f);
        PdfPCell logoCell = new PdfPCell(logoImg, false);
        logoCell.setBorder(Rectangle.NO_BORDER);
        logoCell.setBackgroundColor(NAVY);
        logoCell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        logoAndName.addCell(logoCell);

        PdfPCell nameCell = new PdfPCell();
        nameCell.setBorder(Rectangle.NO_BORDER);
        nameCell.setBackgroundColor(NAVY);
        nameCell.addElement(new Phrase("SOLARSCOPE", FontFactory.getFont(FontFactory.HELVETICA_BOLD, 13, WHITE)));
        nameCell.addElement(new Phrase("LIVING SOLAR INTELLIGENCE PLATFORM", FontFactory.getFont(FontFactory.HELVETICA, 7.5f, AMBER)));
        logoAndName.addCell(nameCell);
        leftBrand.addElement(logoAndName);
        brandRow.addCell(leftBrand);

        PdfPCell rightMeta = new PdfPCell();
        rightMeta.setBorder(Rectangle.NO_BORDER);
        rightMeta.setBackgroundColor(NAVY);
        rightMeta.setHorizontalAlignment(Element.ALIGN_RIGHT);
        Paragraph r1 = new Paragraph("REPORT ID: " + reportId, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8, WHITE));
        r1.setAlignment(Element.ALIGN_RIGHT);
        Paragraph r2 = new Paragraph("LANG: " + lang.toUpperCase(Locale.ROOT) + " • STANDARD A4",
                FontFactory.getFont(FontFactory.HELVETICA, 7.2f, BORDER));
        r2.setAlignment(Element.ALIGN_RIGHT);
        rightMeta.addElement(r1);
        rightMeta.addElement(r2);
        brandRow.addCell(rightMeta);
        cell.addElement(brandRow);

        Paragraph title = new Paragraph("Rooftop Solar Potential &\nFeasibility Assessment", h1Font);
        title.setSpacingBefore(14f);
        title.setSpacingAfter(5f);
        cell.addElement(title);

        Paragraph subtitle = new Paragraph("Technical, Energy, and Financial Analysis", subFont);
        subtitle.setSpacingAfter(12f);
        cell.addElement(subtitle);

        PdfPTable statusBar = new PdfPTable(2);
        statusBar.setWidthPercentage(100);
        statusBar.setWidths(new float[]{2.1f, 0.9f});
        PdfPCell locCell = new PdfPCell(new Phrase("Site: " + shortLocation,
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, WHITE)));
        locCell.setBackgroundColor(DEEP_NAVY);
        locCell.setPadding(8f);
        locCell.setBorderColor(new Color(45, 68, 102));
        statusBar.addCell(locCell);

        PdfPCell stCell = new PdfPCell(new Phrase("STATUS: " + reportStatus.toUpperCase(Locale.ROOT),
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.8f, GREEN)));
        stCell.setBackgroundColor(DEEP_NAVY);
        stCell.setPadding(8f);
        stCell.setHorizontalAlignment(Element.ALIGN_RIGHT);
        stCell.setBorderColor(new Color(45, 68, 102));
        statusBar.addCell(stCell);

        cell.addElement(statusBar);
        hero.addCell(cell);
        document.add(hero);
    }

    private void addSectionTitle(Document document, String num, String title, String subtitle, Font tFont, Font sFont) throws Exception {
        PdfPTable tbl = new PdfPTable(2);
        tbl.setWidthPercentage(100);
        tbl.setWidths(new float[]{0.2f, 2.8f});
        tbl.setSpacingAfter(10f);

        PdfPCell badge = new PdfPCell(new Phrase(num, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, AMBER)));
        badge.setBackgroundColor(NAVY);
        badge.setHorizontalAlignment(Element.ALIGN_CENTER);
        badge.setVerticalAlignment(Element.ALIGN_MIDDLE);
        badge.setPadding(6f);
        badge.setBorder(Rectangle.NO_BORDER);
        tbl.addCell(badge);

        PdfPCell text = new PdfPCell();
        text.setPaddingLeft(8f);
        text.setPaddingBottom(4f);
        text.setBorderWidth(0);
        text.setBorderWidthBottom(1.2f);
        text.setBorderColorBottom(GOLD);
        text.addElement(new Phrase(title, tFont));
        text.addElement(new Paragraph(subtitle, sFont));
        tbl.addCell(text);

        document.add(tbl);
    }

    private void addKpiCell(PdfPTable grid, String label, String value, String subtext, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(WHITE);
        cell.setPadding(8f);
        cell.setBorderColor(BORDER);
        cell.setBorderWidth(0.75f);
        cell.setBorderWidthLeft(3f);
        cell.setBorderColorLeft(accent);

        cell.addElement(new Phrase(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7f, TEXT_MUTED)));
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12f, TEXT_PRIMARY));
        pVal.setSpacingBefore(3f);
        pVal.setSpacingAfter(2f);
        cell.addElement(pVal);
        cell.addElement(new Phrase(subtext, FontFactory.getFont(FontFactory.HELVETICA, 7f, TEXT_MUTED)));
        grid.addCell(cell);
    }

    private void addCalloutCard(Document document, String title, String body, Color accent) throws Exception {
        PdfPTable box = new PdfPTable(1);
        box.setWidthPercentage(100);
        box.setSpacingAfter(8f);
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(BG_LIGHT);
        cell.setPadding(10f);
        cell.setBorderColor(BORDER);
        cell.setBorderWidth(0.75f);
        cell.setBorderWidthLeft(3.5f);
        cell.setBorderColorLeft(accent);

        Paragraph pTitle = new Paragraph(title, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, TEXT_PRIMARY));
        pTitle.setSpacingAfter(3f);
        cell.addElement(pTitle);
        cell.addElement(new Paragraph(body, FontFactory.getFont(FontFactory.HELVETICA, 8.2f, TEXT_MUTED)));
        box.addCell(cell);
        document.add(box);
    }

    private void addStyledRow(PdfPTable table, String label, String value, Font labelFont, Font valFont, int index) {
        Color bg = (index % 2 == 0) ? BG_LIGHT : WHITE;
        PdfPCell c1 = new PdfPCell(new Phrase(label, labelFont));
        c1.setBackgroundColor(bg);
        c1.setPadding(6f);
        c1.setBorderColor(BORDER);
        PdfPCell c2 = new PdfPCell(new Phrase(value != null ? value : "Not available", valFont));
        c2.setBackgroundColor(bg);
        c2.setPadding(6f);
        c2.setBorderColor(BORDER);
        table.addCell(c1);
        table.addCell(c2);
    }

    private void addTableHeaderRow(PdfPTable table, String[] headers) {
        Font hFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, WHITE);
        for (String h : headers) {
            PdfPCell c = new PdfPCell(new Phrase(h, hFont));
            c.setBackgroundColor(NAVY);
            c.setPadding(6f);
            c.setBorderColor(NAVY);
            table.addCell(c);
        }
    }

    private void add4ColRow(PdfPTable table, String col1, String col2, String col3, String col4, int index) {
        Color bg = (index % 2 == 0) ? BG_LIGHT : WHITE;
        Font fBold = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.8f, TEXT_PRIMARY);
        Font fNorm = FontFactory.getFont(FontFactory.HELVETICA, 7.8f, TEXT_PRIMARY);
        String[] vals = {col1, col2, col3, col4};
        for (int i = 0; i < 4; i++) {
            PdfPCell c = new PdfPCell(new Phrase(vals[i] != null ? vals[i] : "-", i == 0 ? fBold : fNorm));
            c.setBackgroundColor(bg);
            c.setPadding(5.2f);
            c.setBorderColor(BORDER);
            table.addCell(c);
        }
    }

    private void addAuditChecks(PdfPTable table,
                                Integer panelCount,
                                Double panelWattage,
                                Double systemSize,
                                Double annualGen,
                                List<MonthlyGenerationDTO> monthlyList,
                                Double annualSavings,
                                Double installCost,
                                Double payback,
                                Double co2) {
        int idx = 0;
        if (panelCount != null && systemSize != null) {
            double expKw = round((panelCount * panelWattage) / 1000.0, 2);
            String st = Math.abs(expKw - systemSize) <= 0.05 ? "PASS" : "ESTIMATE";
            add4ColRow(table, "Capacity vs Module Spec", panelCount + " x " + Math.round(panelWattage) + " Wp = " + expKw + " kWp",
                    fmt(systemSize, 2) + " kWp", st, idx++);
        }
        if (annualGen != null && !monthlyList.isEmpty()) {
            double sum = monthlyList.stream().mapToDouble(MonthlyGenerationDTO::getGenerationKwh).sum();
            String st = Math.abs(sum - annualGen) <= Math.max(15.0, annualGen * 0.015) ? "PASS" : "ESTIMATE";
            add4ColRow(table, "Monthly Sum vs Annual Gen", fmt(annualGen, 0) + " kWh/yr", fmt(sum, 0) + " kWh sum", st, idx++);
        }
        if (annualSavings != null && annualGen != null && annualGen > 0) {
            double exp = Math.round(annualGen * 8.0);
            String st = Math.abs(annualSavings - exp) <= Math.max(200.0, exp * 0.08) ? "PASS" : "ESTIMATE";
            add4ColRow(table, "Savings vs Tariff Model", "INR " + fmt(exp, 0) + " @ 8.0/kWh", "INR " + fmt(annualSavings, 0), st, idx++);
        }
        if (payback != null && installCost != null && annualSavings != null && annualSavings > 0) {
            double exp = round(installCost / annualSavings, 1);
            String st = Math.abs(exp - payback) <= 0.25 ? "PASS" : "ESTIMATE";
            add4ColRow(table, "Payback vs CapEx / Savings", exp + " yrs", fmt(payback, 1) + " yrs", st, idx++);
        }
        if (co2 != null && annualGen != null) {
            double exp = Math.round(annualGen * 0.82);
            String st = Math.abs(exp - co2) <= Math.max(15.0, exp * 0.02) ? "PASS" : "ESTIMATE";
            add4ColRow(table, "CO2 Offset vs Grid Factor", fmt(exp, 0) + " kg (0.82/kWh)", fmt(co2, 0) + " kg CO2", st, idx);
        }
    }

    private Image buildVectorLogo(PdfWriter writer, float size) {
        try {
            PdfContentByte cb = writer.getDirectContent();
            PdfTemplate tmpl = cb.createTemplate(size, size);
            float c = size / 2f;
            float r = size * 0.24f;
            tmpl.setColorStroke(AMBER);
            tmpl.setLineWidth(1.2f);
            for (int i = 0; i < 8; i++) {
                double ang = (i * Math.PI) / 4.0;
                tmpl.moveTo((float) (c + Math.cos(ang) * r * 1.45), (float) (c + Math.sin(ang) * r * 1.45));
                tmpl.lineTo((float) (c + Math.cos(ang) * r * 2.0), (float) (c + Math.sin(ang) * r * 2.0));
            }
            tmpl.stroke();
            tmpl.setColorFill(GOLD);
            tmpl.circle(c, c, r);
            tmpl.fill();
            return Image.getInstance(tmpl);
        } catch (Exception e) {
            return null;
        }
    }

    private Image buildVectorMonthlyChart(PdfWriter writer, List<MonthlyGenerationDTO> monthlyList, float w, float h) {
        try {
            PdfContentByte cb = writer.getDirectContent();
            PdfTemplate tmpl = cb.createTemplate(w, h);
            tmpl.setColorFill(WHITE);
            tmpl.rectangle(0, 0, w, h);
            tmpl.fill();
            tmpl.setColorStroke(BORDER);
            tmpl.setLineWidth(0.8f);
            tmpl.rectangle(0.5f, 0.5f, w - 1f, h - 1f);
            tmpl.stroke();

            float padL = 38f;
            float padR = 16f;
            float padT = 22f;
            float padB = 22f;
            float plotW = w - padL - padR;
            float plotH = h - padT - padB;

            double maxGen = monthlyList.stream().mapToDouble(MonthlyGenerationDTO::getGenerationKwh).max().orElse(100.0);
            if (maxGen <= 0) maxGen = 100.0;
            maxGen *= 1.15;

            BaseFont bf = BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false);
            BaseFont bfNorm = BaseFont.createFont(BaseFont.HELVETICA, BaseFont.WINANSI, false);

            // Title inside chart
            tmpl.beginText();
            tmpl.setFontAndSize(bf, 8.5f);
            tmpl.setColorFill(NAVY);
            tmpl.setTextMatrix(padL, h - 13f);
            tmpl.showText("12-Month Solar Generation Projection (kWh)");
            tmpl.endText();

            // Grid lines
            for (int s = 0; s <= 4; s++) {
                float ratio = s / 4f;
                float gy = padB + ratio * plotH;
                tmpl.setColorStroke(new Color(236, 240, 246));
                tmpl.setLineWidth(0.6f);
                tmpl.moveTo(padL, gy);
                tmpl.lineTo(padL + plotW, gy);
                tmpl.stroke();

                int tick = (int) Math.round(ratio * maxGen);
                tmpl.beginText();
                tmpl.setFontAndSize(bfNorm, 6.5f);
                tmpl.setColorFill(TEXT_MUTED);
                tmpl.showTextAligned(Element.ALIGN_RIGHT, String.valueOf(tick), padL - 4f, gy - 2f, 0);
                tmpl.endText();
            }

            float slotW = plotW / monthlyList.size();
            float barW = Math.min(24f, slotW * 0.55f);
            double peak = monthlyList.stream().mapToDouble(MonthlyGenerationDTO::getGenerationKwh).max().orElse(0.0);

            for (int i = 0; i < monthlyList.size(); i++) {
                MonthlyGenerationDTO m = monthlyList.get(i);
                float barH = (float) Math.max(2.0, (m.getGenerationKwh() / maxGen) * plotH);
                float bx = padL + i * slotW + (slotW - barW) / 2f;

                tmpl.setColorFill(m.getGenerationKwh() >= peak ? GREEN : GOLD);
                tmpl.rectangle(bx, padB, barW, barH);
                tmpl.fill();

                tmpl.beginText();
                tmpl.setFontAndSize(bf, 6.2f);
                tmpl.setColorFill(TEXT_PRIMARY);
                tmpl.showTextAligned(Element.ALIGN_CENTER, String.valueOf(Math.round(m.getGenerationKwh())),
                        bx + barW / 2f, padB + barH + 3f, 0);
                tmpl.setColorFill(TEXT_MUTED);
                tmpl.setFontAndSize(bf, 7f);
                tmpl.showTextAligned(Element.ALIGN_CENTER, m.getMonth() != null ? m.getMonth() : "M" + (i + 1),
                        bx + barW / 2f, padB - 10f, 0);
                tmpl.endText();
            }

            return Image.getInstance(tmpl);
        } catch (Exception e) {
            return null;
        }
    }

    private Image buildVectorPolygonSchematic(PdfWriter writer, String polyJson, float w, float h) {
        try {
            JsonNode arr = objectMapper.readTree(polyJson);
            if (!arr.isArray() || arr.size() < 3) return null;

            List<double[]> pts = new ArrayList<>();
            for (JsonNode node : arr) {
                double lat;
                double lng;
                if (node.isArray() && node.size() >= 2) {
                    lat = node.get(0).asDouble();
                    lng = node.get(1).asDouble();
                } else {
                    lat = node.has("lat") ? node.get("lat").asDouble() : node.path("latitude").asDouble();
                    lng = node.has("lng") ? node.get("lng").asDouble() : node.path("longitude").asDouble();
                }
                pts.add(new double[]{lat, lng});
            }
            if (pts.size() < 3) return null;

            double minLat = pts.stream().mapToDouble(p -> p[0]).min().orElse(0);
            double maxLat = pts.stream().mapToDouble(p -> p[0]).max().orElse(1);
            double minLng = pts.stream().mapToDouble(p -> p[1]).min().orElse(0);
            double maxLng = pts.stream().mapToDouble(p -> p[1]).max().orElse(1);
            double meanLatRad = Math.toRadians((minLat + maxLat) / 2.0);
            double spanX = Math.max(1.0, (maxLng - minLng) * 111320.0 * Math.cos(meanLatRad));
            double spanY = Math.max(1.0, (maxLat - minLat) * 111320.0);

            float drawW = w - 40f;
            float drawH = h - 38f;
            double scale = Math.min(drawW / spanX, drawH / spanY);
            float offX = 20f + (float) ((drawW - spanX * scale) / 2.0);
            float offY = 14f + (float) ((drawH - spanY * scale) / 2.0);

            PdfContentByte cb = writer.getDirectContent();
            PdfTemplate tmpl = cb.createTemplate(w, h);
            tmpl.setColorFill(NAVY);
            tmpl.rectangle(0, 0, w, h);
            tmpl.fill();

            BaseFont bf = BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false);
            tmpl.beginText();
            tmpl.setFontAndSize(bf, 7.5f);
            tmpl.setColorFill(AMBER);
            tmpl.setTextMatrix(12f, h - 14f);
            tmpl.showText("GEODESIC ROOFTOP BOUNDARY SCHEMATIC (" + pts.size() + " VERTICES)");
            tmpl.endText();

            tmpl.setColorFill(new Color(16, 85, 65));
            tmpl.setColorStroke(GREEN);
            tmpl.setLineWidth(1.6f);
            for (int i = 0; i < pts.size(); i++) {
                double mx = (pts.get(i)[1] - minLng) * 111320.0 * Math.cos(meanLatRad);
                double my = (pts.get(i)[0] - minLat) * 111320.0;
                float px = offX + (float) (mx * scale);
                float py = offY + (float) (my * scale);
                if (i == 0) tmpl.moveTo(px, py);
                else tmpl.lineTo(px, py);
            }
            tmpl.closePathFillStroke();
            return Image.getInstance(tmpl);
        } catch (Exception e) {
            return null;
        }
    }

    private List<SolarRecommendationDTO> evaluateEngineeringRules(Double score,
                                                                 Double roofArea,
                                                                 Double usableArea,
                                                                 Double annualGen,
                                                                 Double cloudCover,
                                                                 Double payback) {
        List<SolarRecommendationDTO> recs = new ArrayList<>();
        if (score != null && score > 90.0) {
            recs.add(new SolarRecommendationDTO("Excellent Rooftop for Solar Installation", "RATING",
                    "Solar score is " + round(score, 1) + "/100.",
                    "High insolation yields strong year-round generation.", "High capacity factor across months.", "HIGH"));
        }
        if (roofArea != null && roofArea > 0 && usableArea != null && ((usableArea / roofArea) * 100.0) < 60.0) {
            recs.add(new SolarRecommendationDTO("Increase Panel Placement Density", "UTILIZATION",
                    "Roof utilization is below 60%.",
                    "Review setback corridors or high-wattage mono-PERC modules.", "Potential 20-30% higher installed capacity.", "MEDIUM"));
        }
        if (annualGen != null && annualGen > 3500.0) {
            recs.add(new SolarRecommendationDTO("Evaluate Battery Storage Pairing", "STORAGE",
                    "Annual generation (" + fmt(annualGen, 0) + " kWh) exceeds the 3,500 kWh residential benchmark.",
                    "Surplus daytime yield supports evening peak shifting via LFP storage.", "Subject to site load audit.", "HIGH"));
        }
        if (cloudCover != null && cloudCover > 60.0) {
            recs.add(new SolarRecommendationDTO("Mitigate Cloud Attenuation Losses", "WEATHER",
                    "Mean cloud cover is elevated at " + round(cloudCover, 1) + "%.",
                    "Evaluate MLPE / microinverters for diffuse irradiance recovery.", "Improved low-light string yield.", "MEDIUM"));
        }
        if (payback != null && payback > 0 && payback < 5.0) {
            recs.add(new SolarRecommendationDTO("Financially Attractive Payback Profile", "FINANCIAL",
                    "Simple payback is " + fmt(payback, 1) + " years.",
                    "Rapid capital amortization enables multi-decade net savings.", "Strong unlevered asset return.", "HIGH"));
        }
        return recs;
    }

    private String buildExecutiveConclusion(Double solarScore,
                                            Double roofArea,
                                            Double usableArea,
                                            Double systemSize,
                                            Integer panelCount,
                                            Double annualGen,
                                            Double annualSavings,
                                            Double payback,
                                            Double roi) {
        StringBuilder sb = new StringBuilder();
        if (solarScore != null) {
            sb.append("Site achieved a Solar Score of ").append(round(solarScore, 1)).append("/100. ");
        }
        if (systemSize != null && annualGen != null) {
            sb.append("An array of ").append(fmt(systemSize, 2)).append(" kWp (")
                    .append(panelCount != null ? panelCount : "--").append(" modules across ")
                    .append(usableArea != null ? fmt(usableArea, 1) : (roofArea != null ? fmt(roofArea, 1) : "--"))
                    .append(" m2 usable roof area) generates approximately ").append(fmt(annualGen, 0)).append(" kWh annually. ");
        }
        if (annualSavings != null && payback != null) {
            sb.append("Projected Year-1 utility bill savings of INR ").append(fmt(annualSavings, 0))
                    .append("/year correspond to a simple payback of ").append(fmt(payback, 1)).append(" years")
                    .append(roi != null ? " (" + fmt(roi, 1) + "% Year-1 ROI)." : ".");
        }
        return sb.length() > 0 ? sb.toString() : "Executive metrics anchored strictly to stored analysis telemetry.";
    }

    private String buildReportId(Long recordId) {
        String day = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneId.of("Asia/Kolkata")).format(Instant.now());
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 4).toUpperCase(Locale.ROOT);
        return "SS-RP-" + (recordId != null ? recordId : "LIVE") + "-" + day + "-" + suffix;
    }

    private boolean isNamedAddress(String addr) {
        if (addr == null) return false;
        String t = addr.trim();
        if (t.isEmpty()) return false;
        String lower = t.toLowerCase(Locale.ROOT);
        return !lower.equals("rooftop site") && !lower.equals("selected rooftop site")
                && !lower.equals("rooftop solar site") && !t.startsWith("Rooftop Site (");
    }

    private String formatCoords(Double lat, Double lng) {
        if (lat == null || lng == null || (lat == 0.0 && lng == 0.0)) return "Not available";
        String latH = lat >= 0 ? "N" : "S";
        String lngH = lng >= 0 ? "E" : "W";
        return String.format(Locale.US, "%.5f° %s, %.5f° %s", Math.abs(lat), latH, Math.abs(lng), lngH);
    }

    private Double pickDouble(Double preferred, Double fallback) {
        return preferred != null ? preferred : fallback;
    }

    private double round(double val, int decimals) {
        double f = Math.pow(10, decimals);
        return Math.round(val * f) / f;
    }

    private String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 3) + "...";
    }

    private String fmt(Number num, int maxDec) {
        if (num == null) return "Not available";
        NumberFormat nf = (NumberFormat) numberFormat.clone();
        nf.setMaximumFractionDigits(maxDec);
        return nf.format(num);
    }

    private String normalizeLanguage(String lang) {
        if (lang == null) return "en";
        return switch (lang.toLowerCase(Locale.ROOT).trim()) {
            case "hi", "hindi" -> "hi";
            case "mr", "marathi" -> "mr";
            case "kn", "kannada" -> "kn";
            default -> "en";
        };
    }

    /**
     * Stamps consistent midnight-navy headers on pages 2..N and page numbers ("Page X of Y") on all pages.
     */
    private static class SolarScopePageEvent extends PdfPageEventHelper {
        private final String reportId;
        private final String generatedAt;
        private final String locationLabel;
        private PdfTemplate totalPageTemplate;
        private BaseFont baseFont;
        private BaseFont boldFont;
        private int lastPageNumber = 1;

        SolarScopePageEvent(String reportId, String generatedAt, String locationLabel) {
            this.reportId = reportId;
            this.generatedAt = generatedAt;
            this.locationLabel = locationLabel;
        }

        @Override
        public void onOpenDocument(PdfWriter writer, Document document) {
            totalPageTemplate = writer.getDirectContent().createTemplate(24, 14);
            try {
                baseFont = BaseFont.createFont(BaseFont.HELVETICA, BaseFont.WINANSI, false);
                boldFont = BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false);
            } catch (Exception ignored) {
            }
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            int pageNum = writer.getPageNumber();
            this.lastPageNumber = pageNum;
            PdfContentByte cb = writer.getDirectContent();
            Rectangle page = document.getPageSize();
            float w = page.getWidth();
            float h = page.getHeight();
            float margin = 36f;

            if (pageNum > 1 && boldFont != null && baseFont != null) {
                cb.setColorFill(NAVY);
                cb.rectangle(0, h - 38f, w, 38f);
                cb.fill();
                cb.setColorFill(GOLD);
                cb.rectangle(0, h - 40f, w, 2f);
                cb.fill();

                cb.beginText();
                cb.setFontAndSize(boldFont, 8.5f);
                cb.setColorFill(WHITE);
                cb.setTextMatrix(margin, h - 18f);
                cb.showText("SOLARSCOPE");
                cb.setFontAndSize(baseFont, 6.8f);
                cb.setColorFill(AMBER);
                cb.setTextMatrix(margin, h - 29f);
                cb.showText("ROOFTOP SOLAR ENGINEERING & FINANCIAL ASSESSMENT");

                cb.setFontAndSize(boldFont, 7.5f);
                cb.setColorFill(WHITE);
                cb.showTextAligned(Element.ALIGN_RIGHT, "Report ID: " + reportId, w - margin, h - 18f, 0);
                cb.setFontAndSize(baseFont, 6.8f);
                cb.setColorFill(BORDER);
                String clipLoc = locationLabel.length() > 54 ? locationLabel.substring(0, 51) + "..." : locationLabel;
                cb.showTextAligned(Element.ALIGN_RIGHT, clipLoc, w - margin, h - 29f, 0);
                cb.endText();
            }

            if (baseFont != null && boldFont != null) {
                float footY = 24f;
                cb.setColorStroke(BORDER);
                cb.setLineWidth(0.75f);
                cb.moveTo(margin, footY + 10f);
                cb.lineTo(w - margin, footY + 10f);
                cb.stroke();

                cb.beginText();
                cb.setFontAndSize(baseFont, 7.2f);
                cb.setColorFill(TEXT_MUTED);
                cb.setTextMatrix(margin, footY);
                cb.showText("SolarScope Intelligence Platform • Data-Verified Report");
                cb.showTextAligned(Element.ALIGN_CENTER, "Generated: " + generatedAt, w / 2f, footY, 0);
                String pageTxt = "Page " + pageNum + " of ";
                cb.setFontAndSize(boldFont, 7.2f);
                cb.setColorFill(TEXT_PRIMARY);
                float numW = boldFont.getWidthPoint(pageTxt, 7.2f);
                cb.setTextMatrix(w - margin - numW - 14f, footY);
                cb.showText(pageTxt);
                cb.endText();

                cb.addTemplate(totalPageTemplate, w - margin - 12f, footY);
            }
        }

        @Override
        public void onCloseDocument(PdfWriter writer, Document document) {
            if (boldFont != null && totalPageTemplate != null) {
                ColumnText.showTextAligned(totalPageTemplate, Element.ALIGN_LEFT,
                        new Phrase(String.valueOf(lastPageNumber), FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.2f, TEXT_PRIMARY)),
                        0, 0, 0);
            }
        }
    }
}
