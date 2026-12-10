package com.mpc.report.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.mpc.MpcApplication;
import com.mpc.analysis.domain.Analysis;
import com.mpc.analysis.repository.AnalysisRepository;
import com.mpc.email.repository.EmailHistoryRepository;
import com.mpc.email.service.EmailService;
import com.mpc.report.repository.ReportRepository;
import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.context.WebApplicationContext;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup;

@SpringBootTest(classes = MpcApplication.class)
public class ReportControllerEmailSyncIntegrationTest {

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private Filter springSecurityFilterChain;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AnalysisRepository analysisRepository;

    @Autowired
    private ReportRepository reportRepository;

    @Autowired
    private EmailHistoryRepository emailHistoryRepository;

    @MockitoSpyBean
    private EmailService emailService;

    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private Long createdUserId;

    @BeforeEach
    void setup() {
        mockMvc = webAppContextSetup(webApplicationContext)
                .addFilters(springSecurityFilterChain)
                .build();
    }

    @AfterEach
    void cleanup() {
        if (createdUserId != null) {
            var histories = emailHistoryRepository.findByUserIdOrderBySentAtDesc(createdUserId);
            emailHistoryRepository.deleteAll(histories);
            var reports = reportRepository.findByUserId(createdUserId);
            reportRepository.deleteAll(reports);
            var analyses = analysisRepository.findByUserIdOrderByCreatedAtDesc(createdUserId);
            analysisRepository.deleteAll(analyses);
            userRepository.deleteById(createdUserId);
            createdUserId = null;
        }
    }

    private String authenticate(String name, String email) throws Exception {
        if (userRepository.findByEmail(email).isEmpty()) {
            mockMvc.perform(post("/api/auth/register")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "name", name,
                                    "email", email,
                                    "password", "password123"
                            ))))
                    .andExpect(status().isCreated());
        }
        String loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(loginRes).get("token").asText();
    }

    private byte[] extractPdfFromMime(MimeMessage msg) throws Exception {
        Object content = msg.getContent();
        if (content instanceof Multipart mp) {
            for (int i = 0; i < mp.getCount(); i++) {
                BodyPart part = mp.getBodyPart(i);
                if (part.getFileName() != null && part.getFileName().endsWith(".pdf")) {
                    try (InputStream is = part.getInputStream()) {
                        return is.readAllBytes();
                    }
                }
                if (part.getContent() instanceof Multipart nested) {
                    for (int j = 0; j < nested.getCount(); j++) {
                        BodyPart np = nested.getBodyPart(j);
                        if (np.getFileName() != null && np.getFileName().endsWith(".pdf")) {
                            try (InputStream is = np.getInputStream()) {
                                return is.readAllBytes();
                            }
                        }
                    }
                }
            }
        }
        return null;
    }

    @Test
    void testSaveAndResendEmailAttachExactSyncedPdfAndFallbackTo5PageReport() throws Exception {
        String email = "sync_" + System.nanoTime() + "@solarscope.test";
        String token = authenticate("Omkar Sync", email);
        User user = userRepository.findByEmail(email).orElseThrow();
        createdUserId = user.getId();

        Analysis analysis = new Analysis();
        analysis.setUser(user);
        analysis.setLocationName("Shivaji Nagar, Pune");
        analysis.setLatitude(18.5308);
        analysis.setLongitude(73.8475);
        analysis.setRoofArea(180.0);
        analysis.setUsableArea(135.0);
        analysis.setEstimatedPanels(67);
        analysis.setSystemSize(26.8);
        analysis.setMonthlyGeneration(3800.0);
        analysis.setAnnualGeneration(45600.0);
        analysis.setInstallationCost(1206000.0);
        analysis.setAnnualSavings(364800.0);
        analysis.setRoi(30.2);
        analysis.setPaybackPeriod(3.3);
        analysis.setCo2Reduction(37392.0);
        analysis = analysisRepository.save(analysis);

        JavaMailSender mockMailSender = Mockito.mock(JavaMailSender.class);
        Mockito.when(mockMailSender.createMimeMessage()).thenAnswer(inv -> new MimeMessage(Session.getInstance(new Properties())));
        Mockito.doReturn(mockMailSender).when(emailService).createMailSender();
        ReflectionTestUtils.setField(emailService, "mailUsername", "noreply@solarscope.io");
        ReflectionTestUtils.setField(emailService, "mailPassword", "test-secret");
        ReflectionTestUtils.setField(emailService, "resendApiKey", "");
        ReflectionTestUtils.setField(emailService, "brevoApiKey", "");

        byte[] expectedBytes = "%PDF-1.4\n%SynchronizedMultiPagePayload-SaveAndResend".getBytes(StandardCharsets.UTF_8);
        String expectedB64 = Base64.getEncoder().encodeToString(expectedBytes);

        // 1. Save report auto-email with synced PDF bytes
        String saveRes = mockMvc.perform(post("/api/reports")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "reportName", "Pune Rooftop Solar Assessment",
                                "reportType", "PDF",
                                "analysisId", analysis.getId(),
                                "filePath", "/reports/pune_test.pdf",
                                "language", "en",
                                "pdfBase64", expectedB64,
                                "pdfFilename", "SolarScope-Solar-Assessment-Report-SS-PUNE-1.pdf",
                                "reportId", "SS-PUNE-1",
                                "customerName", "Omkar Sync"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.emailStatus").value("SENT"))
                .andReturn().getResponse().getContentAsString();

        long savedReportId = objectMapper.readTree(saveRes).get("id").asLong();

        // 2. Resend email with synced PDF bytes
        mockMvc.perform(post("/api/reports/" + savedReportId + "/resend-email?lang=en")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "lang", "en",
                                "pdfBase64", expectedB64,
                                "pdfFilename", "SolarScope-Solar-Assessment-Report-SS-PUNE-1.pdf",
                                "reportId", "SS-PUNE-1",
                                "customerName", "Omkar Sync"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailStatus").value("SENT"));

        // 3. Resend email WITHOUT body -> verifies backend fallback produces 5-page redesigned SolarScope PDF
        mockMvc.perform(post("/api/reports/" + savedReportId + "/resend-email?lang=en")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailStatus").value("SENT"));

        ArgumentCaptor<MimeMessage> sentCaptor = ArgumentCaptor.forClass(MimeMessage.class);
        Mockito.verify(mockMailSender, Mockito.times(3)).send(sentCaptor.capture());
        List<MimeMessage> sentList = sentCaptor.getAllValues();

        assertEquals("Your SolarScope Rooftop Solar Assessment Report", sentList.get(0).getSubject());
        assertArrayEquals(expectedBytes, extractPdfFromMime(sentList.get(0)));
        assertArrayEquals(expectedBytes, extractPdfFromMime(sentList.get(1)));

        byte[] fallbackBytes = extractPdfFromMime(sentList.get(2));
        assertNotNull(fallbackBytes);
        try (PdfReader reader = new PdfReader(fallbackBytes)) {
            assertEquals(5, reader.getNumberOfPages());
            String page1 = new PdfTextExtractor(reader).getTextFromPage(1);
            assertTrue(page1.contains("SOLARSCOPE"));
            assertTrue(page1.contains("Omkar Sync"));
            assertTrue(page1.contains("Shivaji Nagar, Pune"));
            assertFalse(page1.contains("SolarSaaS"));
        }
    }
}
