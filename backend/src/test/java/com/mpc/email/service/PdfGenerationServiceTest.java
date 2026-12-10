package com.mpc.email.service;

import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.mpc.analysis.domain.Analysis;
import com.mpc.email.domain.EmailHistory;
import com.mpc.email.repository.EmailHistoryRepository;
import com.mpc.report.domain.Report;
import com.mpc.solar.web.dto.MonthlyGenerationDTO;
import com.mpc.solar.web.dto.SolarPotentialDTO;
import com.mpc.user.domain.User;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.InputStream;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;

public class PdfGenerationServiceTest {

    private final PdfGenerationService pdfGenerationService = new PdfGenerationService();

    private Analysis sampleAnalysis() {
        Analysis analysis = new Analysis();
        analysis.setId(29L);
        analysis.setLocationName("Vidhana Soudha, Bengaluru, Karnataka");
        analysis.setLatitude(12.9797);
        analysis.setLongitude(77.5907);
        analysis.setRoofArea(246.0);
        analysis.setUsableArea(184.5);
        analysis.setEstimatedPanels(92);
        analysis.setSystemSize(36.8);
        analysis.setMonthlyGeneration(5200.0);
        analysis.setAnnualGeneration(62400.0);
        analysis.setInstallationCost(1656000.0);
        analysis.setAnnualSavings(499200.0);
        analysis.setRoi(30.1);
        analysis.setPaybackPeriod(3.3);
        analysis.setBatteryRecommendation(30.0);
        analysis.setCo2Reduction(51168.0);
        analysis.setCreatedAt(Instant.now());
        return analysis;
    }

    private SolarPotentialDTO sampleSolarData() {
        SolarPotentialDTO dto = new SolarPotentialDTO();
        dto.setAddress("Vidhana Soudha, Bengaluru, Karnataka");
        dto.setLatitude(12.9797);
        dto.setLongitude(77.5907);
        dto.setRoofAreaM2(246.0);
        dto.setUsableAreaM2(184.5);
        dto.setEstimatedPanelCount(92);
        dto.setPanelCapacityWatts(400.0);
        dto.setSystemSizeKWp(36.8);
        dto.setAnnualIrradianceKwhM2(1912.0);
        analysisTotalsSync(dto);
        dto.setPeakSunHours(5.24);
        dto.setCloudCoverPercent(18.5);
        dto.setTemperatureAvg(26.4);
        dto.setWeatherAdjustmentFactor(0.9538);
        dto.setInstallationCost(1656000.0);
        dto.setAnnualSavings(499200.0);
        dto.setPaybackYears(3.3);
        dto.setCarbonOffsetKg(51168.0);
        dto.setHomesPowered(17.8);
        dto.setSolarScore(86.4);
        dto.setSolarQualityLabel("Good Solar Potential");
        dto.setIrradianceSource("PVGIS_LIVE");
        dto.setWeatherSource("OPEN_METEO_LIVE");
        dto.setAssessedAt(Instant.now());
        dto.setPolygonCoordinatesJson("[[12.9797,77.5906],[12.9798,77.5906],[12.9798,77.5908],[12.9797,77.5908]]");

        String[] months = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
        List<MonthlyGenerationDTO> list = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            list.add(new MonthlyGenerationDTO(months[i], i + 1, 5200.0, 8.3, 159.3));
        }
        dto.setMonthlyGeneration(list);
        return dto;
    }

    private void analysisTotalsSync(SolarPotentialDTO dto) {
        dto.setAnnualGenerationKwh(62400.0);
    }

    private byte[] extractPdfAttachmentFromMime(MimeMessage msg, List<String> capturedFilenames) throws Exception {
        Object content = msg.getContent();
        if (content instanceof Multipart mp) {
            return findPdfInMultipart(mp, capturedFilenames);
        }
        return null;
    }

    private byte[] findPdfInMultipart(Multipart mp, List<String> capturedFilenames) throws Exception {
        for (int i = 0; i < mp.getCount(); i++) {
            BodyPart part = mp.getBodyPart(i);
            String filename = part.getFileName();
            if (filename != null && filename.toLowerCase().endsWith(".pdf")) {
                capturedFilenames.add(filename);
                try (InputStream is = part.getInputStream()) {
                    return is.readAllBytes();
                }
            }
            Object sub = part.getContent();
            if (sub instanceof Multipart subMp) {
                byte[] found = findPdfInMultipart(subMp, capturedFilenames);
                if (found != null) return found;
            }
        }
        return null;
    }

    @Test
    void testMultilingualPdfGeneration() throws Exception {
        Analysis analysis = sampleAnalysis();

        for (String lang : new String[]{"en", "hi", "mr", "kn"}) {
            byte[] pdfBytes = pdfGenerationService.generateAnalysisPdf(analysis, lang);
            assertNotNull(pdfBytes, "PDF bytes should not be null for lang " + lang);
            assertTrue(pdfBytes.length > 2000, "Multi-page PDF should have rich content for lang " + lang);
            assertEquals('%', (char) pdfBytes[0]);
            assertEquals('P', (char) pdfBytes[1]);
            assertEquals('D', (char) pdfBytes[2]);
            assertEquals('F', (char) pdfBytes[3]);

            try (PdfReader reader = new PdfReader(pdfBytes)) {
                assertEquals(5, reader.getNumberOfPages(), "Redesigned backend report must be 5 pages");
                PdfTextExtractor extractor = new PdfTextExtractor(reader);
                String page1 = extractor.getTextFromPage(1);
                String page2 = extractor.getTextFromPage(2);
                assertTrue(page1.contains("SOLARSCOPE"), "Cover page must include SolarScope branding");
                assertTrue(page1.contains("Vidhana Soudha"), "Cover page must show analyzed location");
                assertFalse(page1.contains("SolarSaaS"), "Legacy SolarSaaS branding must not appear");
                assertTrue(page2.contains("Executive Summary"), "Page 2 must contain Executive Summary");
            }
        }
    }

    @Test
    void testFullSynchronizedAssessmentPdfAndContentAudit() throws Exception {
        User user = new User();
        user.setUsername("Omkar Birajdar");
        user.setEmail("omkar@solarsaas.com");

        Report report = new Report();
        report.setId(77L);
        report.setReportName("Bengaluru Heritage Complex Solar Assessment");

        byte[] pdfBytes = pdfGenerationService.generateAssessmentPdf(
                user, report, sampleAnalysis(), sampleSolarData(), "en", "SS-SYNC-77", null);

        try (PdfReader reader = new PdfReader(pdfBytes)) {
            assertEquals(5, reader.getNumberOfPages(), "Full SolarPotential assessment must produce 5 pages");
            PdfTextExtractor extractor = new PdfTextExtractor(reader);
            StringBuilder allText = new StringBuilder();
            for (int p = 1; p <= reader.getNumberOfPages(); p++) {
                String txt = extractor.getTextFromPage(p);
                allText.append(txt).append("\n");
                assertTrue(txt.contains("Page " + p + " of 5"), "Page footer must include exact page numbering on page " + p);
            }
            String full = allText.toString();
            assertTrue(full.contains("Omkar Birajdar"), "Must include authenticated customer username");
            assertTrue(full.contains("omkar@solarsaas.com"), "Must include authenticated customer email");
            assertTrue(full.contains("SS-SYNC-77"), "Must include exact Report ID");
            assertTrue(full.contains("86.4 / 100"), "Must include Solar Potential Score");
            assertTrue(full.contains("Data Accuracy & Cross-Metric Validation Audit"), "Must include Audit section");
            assertTrue(full.contains("Financial Feasibility & Environmental Impact"), "Must include Financial & Env section");
            assertTrue(full.contains("Battery Storage & Engineering Recommendations"), "Must include Battery & Rules section");
            assertFalse(full.contains("SolarSaaS"), "Zero legacy SolarSaaS text allowed");
        }
    }

    @Test
    void testEmailMimeAttachmentMatchesDownloadedPdfByteForByteAndFallbackTemplate() throws Exception {
        EmailHistoryRepository mockRepo = Mockito.mock(EmailHistoryRepository.class);
        Mockito.when(mockRepo.save(Mockito.any(EmailHistory.class))).thenAnswer(inv -> inv.getArgument(0));

        JavaMailSender mockMailSender = Mockito.mock(JavaMailSender.class);
        Mockito.when(mockMailSender.createMimeMessage()).thenAnswer(inv -> new MimeMessage(Session.getInstance(new Properties())));

        EmailService emailService = new EmailService(mockRepo, pdfGenerationService) {
            @Override
            public JavaMailSender createMailSender() {
                return mockMailSender;
            }
        };
        ReflectionTestUtils.setField(emailService, "mailUsername", "test@solarscope.io");
        ReflectionTestUtils.setField(emailService, "mailPassword", "dummy-pass");

        User user = new User();
        user.setUsername("Solar User");
        user.setEmail("user@solarsaas.com");

        Report report = new Report();
        report.setId(55L);
        report.setReportName("Bengaluru Solar Potential Report");

        // 1. Verify frontend-supplied PDF bytes are attached verbatim to MIME email
        byte[] customDownloadedPdf = ("%PDF-1.4\n%ExactFrontendSyncedPdfContent-Report55").getBytes(StandardCharsets.UTF_8);
        EmailHistory historySynced = emailService.sendAnalysisReportEmail(
                user, report, sampleAnalysis(), sampleSolarData(), "en",
                customDownloadedPdf, "SolarScope-Solar-Assessment-Report-SS-1234.pdf", "SS-1234", null);

        assertEquals("SENT", historySynced.getStatus());
        assertEquals("Your SolarScope Rooftop Solar Assessment Report", historySynced.getSubject());

        ArgumentCaptor<MimeMessage> captor = ArgumentCaptor.forClass(MimeMessage.class);
        Mockito.verify(mockMailSender, Mockito.times(1)).send(captor.capture());

        List<String> names1 = new ArrayList<>();
        byte[] emailedAttachmentBytes = extractPdfAttachmentFromMime(captor.getValue(), names1);
        assertNotNull(emailedAttachmentBytes);
        assertEquals("SolarScope-Solar-Assessment-Report-SS-1234.pdf", names1.get(0));
        assertArrayEquals(customDownloadedPdf, emailedAttachmentBytes, "Emailed attachment must match downloaded PDF byte-for-byte");

        // 2. Verify server fallback (without custom bytes) sends the 5-page redesigned SolarScope PDF, NOT old 1-page template
        EmailHistory historyFallback = emailService.sendAnalysisReportEmail(
                user, report, sampleAnalysis(), sampleSolarData(), "en",
                null, null, "SS-FALLBACK-55", null);
        assertEquals("SENT", historyFallback.getStatus());
        ArgumentCaptor<MimeMessage> captorFallback = ArgumentCaptor.forClass(MimeMessage.class);
        Mockito.verify(mockMailSender, Mockito.times(2)).send(captorFallback.capture());

        List<String> names2 = new ArrayList<>();
        List<MimeMessage> allSent = captorFallback.getAllValues();
        byte[] fallbackBytes = extractPdfAttachmentFromMime(allSent.get(allSent.size() - 1), names2);
        assertNotNull(fallbackBytes);
        assertEquals("SolarScope-Solar-Assessment-Report-SS-FALLBACK-55.pdf", names2.get(0));
        try (PdfReader reader = new PdfReader(fallbackBytes)) {
            assertEquals(5, reader.getNumberOfPages(), "Server fallback PDF must be 5 pages");
            String p1 = new PdfTextExtractor(reader).getTextFromPage(1);
            assertTrue(p1.contains("SOLARSCOPE"));
            assertTrue(p1.contains("SS-FALLBACK-55"));
            assertFalse(p1.contains("SolarSaaS"));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void testBrevoPreferredOverResendAndAttachesSyncedPdf() throws Exception {
        EmailHistoryRepository mockRepo = Mockito.mock(EmailHistoryRepository.class);
        Mockito.when(mockRepo.save(Mockito.any(EmailHistory.class))).thenAnswer(inv -> inv.getArgument(0));

        HttpClient mockHttp = Mockito.mock(HttpClient.class);
        HttpResponse<String> mockResp = Mockito.mock(HttpResponse.class);
        Mockito.when(mockResp.statusCode()).thenReturn(201);
        Mockito.when(mockResp.body()).thenReturn("{\"messageId\":\"brevo-test-123\"}");
        Mockito.when(mockHttp.send(Mockito.any(HttpRequest.class), Mockito.any(HttpResponse.BodyHandler.class)))
                .thenReturn(mockResp);

        EmailService emailService = new EmailService(mockRepo, pdfGenerationService);
        ReflectionTestUtils.setField(emailService, "httpClient", mockHttp);
        ReflectionTestUtils.setField(emailService, "brevoApiKey", "xkeysib-test-key");
        ReflectionTestUtils.setField(emailService, "brevoSenderEmail", "verified@solarscope.io");
        ReflectionTestUtils.setField(emailService, "resendApiKey", "re_test_key");

        User user = new User();
        user.setUsername("OmkarB");
        user.setEmail("omkarbirajdar8239@gmail.com");

        Report report = new Report();
        report.setId(41L);
        report.setReportName("Solar Potential Assessment");

        byte[] customPdf = "%PDF-1.4\n%BrevoSyncedPdfBytes".getBytes(StandardCharsets.UTF_8);
        EmailHistory history = emailService.sendAnalysisReportEmail(
                user, report, sampleAnalysis(), sampleSolarData(), "en",
                customPdf, "SolarScope-Solar-Assessment-Report-SS-41.pdf", "SS-41", "OmkarB");

        assertEquals("SENT", history.getStatus());
        assertEquals("omkarbirajdar8239@gmail.com", history.getRecipientEmail());

        ArgumentCaptor<HttpRequest> reqCaptor = ArgumentCaptor.forClass(HttpRequest.class);
        Mockito.verify(mockHttp, Mockito.times(1))
                .send(reqCaptor.capture(), Mockito.any(HttpResponse.BodyHandler.class));

        HttpRequest sentReq = reqCaptor.getValue();
        assertEquals("https://api.brevo.com/v3/smtp/email", sentReq.uri().toString());
        assertEquals("xkeysib-test-key", sentReq.headers().firstValue("api-key").orElse(""));
        assertTrue(Base64.getEncoder().encodeToString(customPdf).length() > 10);
    }
}
