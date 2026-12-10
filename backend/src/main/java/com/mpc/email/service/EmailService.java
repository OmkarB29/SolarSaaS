package com.mpc.email.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpc.analysis.domain.Analysis;
import com.mpc.email.domain.EmailHistory;
import com.mpc.email.repository.EmailHistoryRepository;
import com.mpc.report.domain.Report;
import com.mpc.solar.web.dto.SolarPotentialDTO;
import com.mpc.user.domain.User;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.text.NumberFormat;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final EmailHistoryRepository emailHistoryRepository;
    private final PdfGenerationService pdfGenerationService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Value("${spring.mail.host:smtp.gmail.com}")
    private String mailHost;

    @Value("${spring.mail.port:587}")
    private int mailPort;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    @Value("${resend.api.key:${RESEND_API_KEY:}}")
    private String resendApiKey;

    @Value("${brevo.api.key:${BREVO_API_KEY:}}")
    private String brevoApiKey;

    @Value("${brevo.sender.email:${BREVO_SENDER_EMAIL:}}")
    private String brevoSenderEmail;

    private final NumberFormat numberFormat = NumberFormat.getNumberInstance(new Locale("en", "IN"));

    public EmailService(EmailHistoryRepository emailHistoryRepository,
                        PdfGenerationService pdfGenerationService) {
        this.emailHistoryRepository = emailHistoryRepository;
        this.pdfGenerationService = pdfGenerationService;
    }

    public boolean isResendConfigured() {
        return resendApiKey != null && !resendApiKey.trim().isEmpty() && !resendApiKey.startsWith("${");
    }

    public boolean isBrevoConfigured() {
        return brevoApiKey != null && !brevoApiKey.trim().isEmpty() && !brevoApiKey.startsWith("${");
    }

    public boolean isMailConfigured() {
        return isResendConfigured() || isBrevoConfigured() ||
               (mailUsername != null && !mailUsername.trim().isEmpty() &&
                mailPassword != null && !mailPassword.trim().isEmpty());
    }

    public EmailHistory sendAnalysisReportEmail(User user, Report report, Analysis analysis) {
        return sendAnalysisReportEmail(user, report, analysis, user.getPreferredLanguage());
    }

    public EmailHistory sendAnalysisReportEmail(User user, Report report, Analysis analysis, String language) {
        return sendAnalysisReportEmail(user, report, analysis, null, language, null, null, null, null);
    }

    public EmailHistory sendAnalysisReportEmail(User user,
                                                Report report,
                                                Analysis analysis,
                                                SolarPotentialDTO solarData,
                                                String language,
                                                byte[] customPdfBytes,
                                                String customPdfFilename,
                                                String explicitReportId,
                                                String overrideCustomerName) {
        String lang = normalizeLanguage(language != null ? language : user.getPreferredLanguage());
        String recipientEmail = user.getEmail();
        String subject = getLocalizedSubject(lang);
        Instant now = Instant.now();

        String resolvedReportId = (explicitReportId != null && !explicitReportId.isBlank())
                ? explicitReportId.trim()
                : buildReportId(report != null ? report.getId() : (analysis != null ? analysis.getId() : null));

        String resolvedFilename = sanitizeAttachmentFilename(customPdfFilename, resolvedReportId);

        if (!isMailConfigured()) {
            String warning = "No email delivery provider configured (set RESEND_API_KEY, BREVO_API_KEY, or MAIL_USERNAME/PASSWORD).";
            log.warn("[AUTO-EMAIL] Skipped sending report email to {}: {}", recipientEmail, warning);
            EmailHistory history = new EmailHistory(user, report, recipientEmail, subject, "FAILED", now, warning);
            return emailHistoryRepository.save(history);
        }

        try {
            byte[] pdfBytes = isValidPdfBytes(customPdfBytes)
                    ? customPdfBytes
                    : pdfGenerationService.generateAssessmentPdf(
                            user, report, analysis, solarData, lang, resolvedReportId, overrideCustomerName);

            String htmlBody = buildHtmlBody(user, analysis, solarData, lang, resolvedReportId, overrideCustomerName);

            if (isBrevoConfigured()) {
                String recipientDisplay = (overrideCustomerName != null && !overrideCustomerName.isBlank())
                        ? overrideCustomerName.trim()
                        : user.getUsername();
                log.info("[AUTO-EMAIL] Sending synchronized SolarScope ({}) report [{}] to {} via Brevo HTTPS API...", lang, resolvedFilename, recipientEmail);
                sendViaBrevoHttp(recipientEmail, recipientDisplay, subject, htmlBody, pdfBytes, resolvedFilename);
            } else if (isResendConfigured()) {
                log.info("[AUTO-EMAIL] Sending synchronized SolarScope ({}) report [{}] to {} via Resend HTTPS API...", lang, resolvedFilename, recipientEmail);
                sendViaResendHttp(recipientEmail, subject, htmlBody, pdfBytes, resolvedFilename);
            } else {
                log.info("[AUTO-EMAIL] Sending synchronized SolarScope ({}) report [{}] to {} via SMTP ({}:{})...", lang, resolvedFilename, recipientEmail, mailHost, mailPort);
                sendViaSmtp(recipientEmail, subject, htmlBody, pdfBytes, resolvedFilename);
            }

            log.info("[AUTO-EMAIL] Successfully delivered synchronized ({}) report email with PDF attachment {} to {}", lang, resolvedFilename, recipientEmail);
            EmailHistory history = new EmailHistory(user, report, recipientEmail, subject, "SENT", now, null);
            return emailHistoryRepository.save(history);
        } catch (Exception e) {
            String errorMsg = e.getMessage();
            if (errorMsg != null && (errorMsg.contains("timed out") || errorMsg.contains("MailConnectException"))) {
                errorMsg = "Render blocks direct SMTP ports 587/465. To send emails on Render, add RESEND_API_KEY (from resend.com) or BREVO_API_KEY (from brevo.com) to your Render environment variables.";
            } else {
                errorMsg = "Email delivery failed: " + errorMsg;
            }

            log.error("[AUTO-EMAIL] Failed to send report email to {}: {}", recipientEmail, errorMsg);
            EmailHistory history = new EmailHistory(user, report, recipientEmail, subject, "FAILED", now, errorMsg);
            return emailHistoryRepository.save(history);
        }
    }

    private boolean isValidPdfBytes(byte[] bytes) {
        return bytes != null && bytes.length >= 5
                && bytes[0] == '%'
                && bytes[1] == 'P'
                && bytes[2] == 'D'
                && bytes[3] == 'F'
                && bytes[4] == '-';
    }

    private String sanitizeAttachmentFilename(String candidate, String reportId) {
        if (candidate != null && !candidate.isBlank()) {
            String clean = candidate.trim().replaceAll("[^a-zA-Z0-9._-]", "_");
            if (!clean.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
                clean += ".pdf";
            }
            if (clean.length() >= 8) {
                return clean;
            }
        }
        return "SolarScope-Solar-Assessment-Report-" + reportId + ".pdf";
    }

    private String buildReportId(Long recordId) {
        String day = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneId.of("Asia/Kolkata")).format(Instant.now());
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 4).toUpperCase(Locale.ROOT);
        return "SS-RP-" + (recordId != null ? recordId : "LIVE") + "-" + day + "-" + suffix;
    }

    private void sendViaResendHttp(String recipientEmail, String subject, String htmlBody, byte[] pdfBytes, String filename) throws Exception {
        String base64Pdf = Base64.getEncoder().encodeToString(pdfBytes);
        Map<String, Object> attachment = Map.of(
                "filename", filename,
                "content", base64Pdf
        );

        String fromAddress = "SolarScope <onboarding@resend.dev>";

        Map<String, Object> payload = Map.of(
                "from", fromAddress,
                "to", List.of(recipientEmail),
                "subject", subject,
                "html", htmlBody,
                "attachments", List.of(attachment)
        );

        String jsonPayload = objectMapper.writeValueAsString(payload);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://api.resend.com/emails"))
                .header("Authorization", "Bearer " + resendApiKey.trim())
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(15))
                .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new RuntimeException("Resend API rejected request (HTTP " + response.statusCode() + "): " + response.body());
        }
    }

    private void sendViaBrevoHttp(String recipientEmail, String recipientName, String subject, String htmlBody, byte[] pdfBytes, String filename) throws Exception {
        String base64Pdf = Base64.getEncoder().encodeToString(pdfBytes);
        Map<String, Object> attachment = Map.of(
                "name", filename,
                "content", base64Pdf
        );

        String senderEmail = (brevoSenderEmail != null && brevoSenderEmail.contains("@"))
                ? brevoSenderEmail.trim()
                : ((mailUsername != null && mailUsername.contains("@")) ? mailUsername.trim() : "solarsaas.project@gmail.com");
        Map<String, Object> sender = Map.of(
                "name", "SolarScope Intelligence",
                "email", senderEmail
        );

        Map<String, Object> to = Map.of(
                "email", recipientEmail,
                "name", recipientName != null && !recipientName.isBlank() ? recipientName : "SolarScope Client"
        );

        Map<String, Object> payload = Map.of(
                "sender", sender,
                "to", List.of(to),
                "subject", subject,
                "htmlContent", htmlBody,
                "attachment", List.of(attachment)
        );

        String jsonPayload = objectMapper.writeValueAsString(payload);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://api.brevo.com/v3/smtp/email"))
                .header("api-key", brevoApiKey.trim())
                .header("Content-Type", "application/json")
                .header("accept", "application/json")
                .timeout(Duration.ofSeconds(15))
                .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new RuntimeException("Brevo API rejected request (HTTP " + response.statusCode() + "): " + response.body());
        }
    }

    private void sendViaSmtp(String recipientEmail, String subject, String htmlBody, byte[] pdfBytes, String filename) throws Exception {
        JavaMailSender mailSender = createMailSender();
        MimeMessage mimeMessage = mailSender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, "UTF-8");

        helper.setFrom(mailUsername, "SolarScope Intelligence");
        helper.setTo(recipientEmail);
        helper.setSubject(subject);
        helper.setText(htmlBody, true);
        helper.addAttachment(filename, new ByteArrayResource(pdfBytes), "application/pdf");

        mailSender.send(mimeMessage);
    }

    public JavaMailSender createMailSender() {
        JavaMailSenderImpl sender = new JavaMailSenderImpl();
        sender.setHost(mailHost);
        sender.setPort(mailPort);
        sender.setUsername(mailUsername);
        sender.setPassword(mailPassword);

        Properties props = sender.getJavaMailProperties();
        props.put("mail.transport.protocol", "smtp");
        props.put("mail.smtp.auth", "true");
        if (mailPort == 465) {
            props.put("mail.smtp.ssl.enable", "true");
            props.put("mail.smtp.socketFactory.port", "465");
            props.put("mail.smtp.socketFactory.class", "javax.net.ssl.SSLSocketFactory");
        } else {
            props.put("mail.smtp.starttls.enable", "true");
        }
        props.put("mail.smtp.ssl.trust", "*");
        props.put("mail.smtp.connectiontimeout", "20000");
        props.put("mail.smtp.timeout", "20000");
        props.put("mail.smtp.writetimeout", "20000");

        return sender;
    }

    private String normalizeLanguage(String lang) {
        if (lang == null) return "en";
        String lower = lang.toLowerCase().trim();
        return switch (lower) {
            case "hi", "hindi" -> "hi";
            case "mr", "marathi" -> "mr";
            case "kn", "kannada" -> "kn";
            default -> "en";
        };
    }

    private String getLocalizedSubject(String lang) {
        return switch (lang) {
            case "hi" -> "Your SolarScope Rooftop Solar Assessment Report (सौर मूल्यांकन रिपोर्ट)";
            case "mr" -> "Your SolarScope Rooftop Solar Assessment Report (सौर मूल्यांकन अहवाल)";
            case "kn" -> "Your SolarScope Rooftop Solar Assessment Report (ಸೌರ ಮೌಲ್ಯಮಾಪನ ವರದಿ)";
            default -> "Your SolarScope Rooftop Solar Assessment Report";
        };
    }

    private String buildHtmlBody(User user,
                                 Analysis analysis,
                                 SolarPotentialDTO solarData,
                                 String lang,
                                 String reportId,
                                 String overrideCustomerName) {
        String name = (overrideCustomerName != null && !overrideCustomerName.isBlank())
                ? overrideCustomerName.trim()
                : (user.getUsername() != null && !user.getUsername().isBlank() ? user.getUsername() : "SolarScope Client");

        String location = (solarData != null && solarData.getAddress() != null && !solarData.getAddress().isBlank())
                ? solarData.getAddress()
                : (analysis.getLocationName() != null ? analysis.getLocationName() : "Analyzed Rooftop Site");

        String area = format(analysis.getRoofArea()) + " m² (Usable: " + format(analysis.getUsableArea()) + " m²)";
        String panels = format(analysis.getEstimatedPanels()) + " modules";
        String systemSize = format(analysis.getSystemSize()) + " kWp";
        String generation = format(analysis.getAnnualGeneration()) + " kWh / year (" + format(analysis.getMonthlyGeneration()) + " kWh/mo)";
        String savings = "INR " + format(analysis.getAnnualSavings()) + " / year";
        String roi = format(analysis.getRoi()) + "% (Payback ~" + format(analysis.getPaybackPeriod()) + " yrs)";
        String co2 = format(analysis.getCo2Reduction()) + " kg CO2 / year";
        String scoreLine = (solarData != null && solarData.getSolarScore() > 0)
                ? roundStr(solarData.getSolarScore()) + " / 100 (" + (solarData.getSolarQualityLabel() != null ? solarData.getSolarQualityLabel() : "Verified") + ")"
                : "Attached in Full Report";

        String greeting = switch (lang) {
            case "hi" -> "नमस्ते <strong>" + escapeHtml(name) + "</strong>,";
            case "mr" -> "नमस्कार <strong>" + escapeHtml(name) + "</strong>,";
            case "kn" -> "ನಮಸ್ಕಾರ <strong>" + escapeHtml(name) + "</strong>,";
            default -> "Hello <strong>" + escapeHtml(name) + "</strong>,";
        };

        String intro = switch (lang) {
            case "hi" -> "आपका पूर्ण SolarScope रूफटॉप सौर मूल्यांकन तैयार है और इस ईमेल के साथ संलग्न है।";
            case "mr" -> "तुमचे पूर्ण SolarScope रूफटॉप सौर मूल्यांकन तयार आहे आणि या ईमेलसोबत जोडलेले आहे.";
            case "kn" -> "ನಿಮ್ಮ ಸಂಪೂರ್ಣ SolarScope ರೂಫ್‌ಟಾಪ್ ಸೌರ ಮೌಲ್ಯಮಾಪನ ಸಿದ್ಧವಾಗಿದೆ ಮತ್ತು ಈ ಇಮೇಲ್‌ನೊಂದಿಗೆ ಲಗತ್ತಿಸಲಾಗಿದೆ.";
            default -> "Your multi-page SolarScope Rooftop Solar Potential & Feasibility Assessment is ready and attached to this email as a PDF.";
        };

        return """
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="UTF-8">
              <style>
                body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #172033; background-color: #f5f7fb; margin: 0; padding: 20px; }
                .container { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; }
                .header { background: #0B1424; color: #ffffff; padding: 26px 24px; border-bottom: 3px solid #F5A623; }
                .header h1 { margin: 0; font-size: 20px; color: #FFC857; letter-spacing: -0.01em; }
                .badge { display: inline-block; margin-top: 8px; background: #101E32; color: #10B981; border: 1px solid #294166; border-radius: 6px; padding: 4px 10px; font-size: 11px; font-weight: 600; }
                .content { padding: 24px; }
                .metric-box { background: #F5F7FB; border-radius: 10px; border: 1px solid #e2e8f0; padding: 14px 16px; margin: 16px 0; }
                .metric-row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #e2e8f0; }
                .metric-label { color: #64748B; font-size: 13px; }
                .metric-val { font-weight: 600; color: #172033; font-size: 13px; text-align: right; }
                .footer { background: #F5F7FB; padding: 16px 24px; text-align: center; font-size: 12px; color: #64748B; border-top: 1px solid #e2e8f0; }
              </style>
            </head>
            <body>
              <div class="container">
                <div class="header">
                  <h1>SolarScope — Rooftop Solar Assessment Report</h1>
                  <p style="margin: 5px 0 0; font-size: 13px; color: #cbd5e1;">Technical, Energy, Financial &amp; Environmental Feasibility</p>
                  <span class="badge">Report ID: %s</span>
                </div>
                <div class="content">
                  <p style="margin-top:0;">%s</p>
                  <p style="color:#475569; line-height:1.55;">%s</p>

                  <div class="metric-box">
                    <div class="metric-row">
                      <span class="metric-label">Project Location</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">Solar Potential Score</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">System Capacity</span>
                      <span class="metric-val">%s (%s)</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">Roof Area</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">Annual Solar Generation</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">Estimated Annual Savings</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row">
                      <span class="metric-label">Projected Year-1 ROI &amp; Payback</span>
                      <span class="metric-val">%s</span>
                    </div>
                    <div class="metric-row" style="border-bottom: none;">
                      <span class="metric-label">Annual CO2 Reduction</span>
                      <span class="metric-val">%s</span>
                    </div>
                  </div>

                  <p style="font-size: 12.5px; color: #64748B; line-height: 1.5; margin-bottom: 0;">
                    The attached multi-page PDF contains your complete Cover Page, Customer Dossier, Executive Summary, Rooftop Technical Assessment, Energy Generation Analytics, Financial Feasibility Schedule, Environmental Impact, and Engineering Recommendations.
                  </p>
                </div>
                <div class="footer">
                  <p style="margin:0;">&copy; 2026 SolarScope • Living Solar Intelligence Platform</p>
                </div>
              </div>
            </body>
            </html>
            """.formatted(
                escapeHtml(reportId),
                greeting,
                intro,
                escapeHtml(location),
                escapeHtml(scoreLine),
                escapeHtml(systemSize),
                escapeHtml(panels),
                escapeHtml(area),
                escapeHtml(generation),
                escapeHtml(savings),
                escapeHtml(roi),
                escapeHtml(co2)
        );
    }

    private String escapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;");
    }

    private String roundStr(double v) {
        return numberFormat.format(Math.round(v * 10.0) / 10.0);
    }

    private String format(Double value) {
        if (value == null) return "N/A";
        return numberFormat.format(Math.round(value * 10.0) / 10.0);
    }

    private String format(Integer value) {
        if (value == null) return "N/A";
        return numberFormat.format(value);
    }
}
