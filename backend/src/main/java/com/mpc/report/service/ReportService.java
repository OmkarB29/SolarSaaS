package com.mpc.report.service;

import com.mpc.analysis.domain.Analysis;
import com.mpc.analysis.repository.AnalysisRepository;
import com.mpc.report.domain.Report;
import com.mpc.report.repository.ReportRepository;
import com.mpc.report.web.dto.ReportEmailRequest;
import com.mpc.report.web.dto.ReportRequest;
import com.mpc.report.web.dto.ReportResponse;
import com.mpc.solar.mapper.SolarPotentialMapper;
import com.mpc.solar.repository.SolarPotentialRepository;
import com.mpc.solar.web.dto.SolarPotentialDTO;
import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Base64;
import java.util.List;

@Service
public class ReportService {

    private static final Logger log = LoggerFactory.getLogger(ReportService.class);
    private static final int MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB safeguard

    private final ReportRepository reportRepository;
    private final UserRepository userRepository;
    private final AnalysisRepository analysisRepository;
    private final com.mpc.email.service.EmailService emailService;
    private final SolarPotentialRepository solarPotentialRepository;
    private final SolarPotentialMapper solarPotentialMapper;

    public ReportService(ReportRepository reportRepository,
                         UserRepository userRepository,
                         AnalysisRepository analysisRepository,
                         com.mpc.email.service.EmailService emailService) {
        this(reportRepository, userRepository, analysisRepository, emailService, null, null);
    }

    @Autowired
    public ReportService(ReportRepository reportRepository,
                         UserRepository userRepository,
                         AnalysisRepository analysisRepository,
                         com.mpc.email.service.EmailService emailService,
                         SolarPotentialRepository solarPotentialRepository,
                         SolarPotentialMapper solarPotentialMapper) {
        this.reportRepository = reportRepository;
        this.userRepository = userRepository;
        this.analysisRepository = analysisRepository;
        this.emailService = emailService;
        this.solarPotentialRepository = solarPotentialRepository;
        this.solarPotentialMapper = solarPotentialMapper;
    }

    @Transactional
    public ReportResponse saveReport(String email, ReportRequest request) {
        User user = getUser(email);
        Analysis analysis = getAnalysisAndValidateOwnership(request.getAnalysisId(), user.getId());

        Report report = new Report();
        report.setUser(user);
        report.setAnalysis(analysis);
        report.setReportName(request.getReportName());
        report.setReportType(request.getReportType());
        report.setFilePath(request.getFilePath());
        report.setReportPath(request.getFilePath());

        Report savedReport = reportRepository.save(report);

        String emailStatus = "DISABLED";
        String emailMessage = null;

        if (Boolean.TRUE.equals(user.getAutoEmailReports())) {
            String lang = (request.getLanguage() != null && !request.getLanguage().isBlank())
                    ? request.getLanguage()
                    : user.getPreferredLanguage();
            byte[] customPdf = decodeValidatedPdf(request.getPdfBase64());
            SolarPotentialDTO solarDto = resolveLinkedSolarData(analysis.getId());

            var history = emailService.sendAnalysisReportEmail(
                    user,
                    savedReport,
                    analysis,
                    solarDto,
                    lang,
                    customPdf,
                    request.getPdfFilename(),
                    request.getReportId(),
                    request.getCustomerName()
            );
            emailStatus = history.getStatus();
            emailMessage = history.getErrorMessage();
        }

        return toResponse(savedReport, emailStatus, emailMessage);
    }

    @Transactional(readOnly = true)
    public List<ReportResponse> getUserReports(String email) {
        User user = getUser(email);
        return reportRepository.findByUserIdOrderByGeneratedAtDesc(user.getId())
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public ReportResponse getReportById(String email, Long id) {
        User user = getUser(email);
        return reportRepository.findByIdAndUserId(id, user.getId())
                .map(this::toResponse)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
    }

    @Transactional
    public void deleteReport(String email, Long id) {
        User user = getUser(email);
        Report report = reportRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        reportRepository.delete(report);
    }

    @Transactional
    public ReportResponse resendReportEmail(String email, Long id) {
        return resendReportEmail(email, id, null, null);
    }

    @Transactional
    public ReportResponse resendReportEmail(String email, Long id, String lang) {
        return resendReportEmail(email, id, lang, null);
    }

    @Transactional
    public ReportResponse resendReportEmail(String email, Long id, String lang, ReportEmailRequest emailRequest) {
        User user = getUser(email);
        Report report = reportRepository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));

        String requestLang = emailRequest != null && emailRequest.getLang() != null && !emailRequest.getLang().isBlank()
                ? emailRequest.getLang()
                : lang;
        String language = (requestLang != null && !requestLang.isBlank()) ? requestLang : user.getPreferredLanguage();

        byte[] customPdf = emailRequest != null ? decodeValidatedPdf(emailRequest.getPdfBase64()) : null;
        String pdfFilename = emailRequest != null ? emailRequest.getPdfFilename() : null;
        String reportId = emailRequest != null ? emailRequest.getReportId() : null;
        String customerName = emailRequest != null ? emailRequest.getCustomerName() : null;
        SolarPotentialDTO solarDto = resolveLinkedSolarData(report.getAnalysis().getId());

        var history = emailService.sendAnalysisReportEmail(
                user,
                report,
                report.getAnalysis(),
                solarDto,
                language,
                customPdf,
                pdfFilename,
                reportId,
                customerName
        );
        return toResponse(report, history.getStatus(), history.getErrorMessage());
    }

    private SolarPotentialDTO resolveLinkedSolarData(Long analysisId) {
        if (analysisId == null || solarPotentialRepository == null || solarPotentialMapper == null) {
            return null;
        }
        try {
            return solarPotentialRepository.findFirstByAnalysisIdOrderByCreatedAtDesc(analysisId)
                    .map(solarPotentialMapper::toDTO)
                    .orElse(null);
        } catch (Exception e) {
            log.warn("Could not resolve linked SolarPotential for analysis {}: {}", analysisId, e.getMessage());
            return null;
        }
    }

    private byte[] decodeValidatedPdf(String base64) {
        if (base64 == null || base64.isBlank()) return null;
        try {
            String trimmed = base64.trim();
            int commaIdx = trimmed.indexOf(',');
            if (trimmed.startsWith("data:") && commaIdx > 0) {
                trimmed = trimmed.substring(commaIdx + 1);
            }
            byte[] decoded = Base64.getDecoder().decode(trimmed);
            if (decoded.length < 5 || decoded.length > MAX_PDF_BYTES) {
                return null;
            }
            if (decoded[0] != '%' || decoded[1] != 'P' || decoded[2] != 'D' || decoded[3] != 'F' || decoded[4] != '-') {
                return null;
            }
            return decoded;
        } catch (IllegalArgumentException e) {
            log.warn("Ignored invalid Base64 PDF payload from client: {}", e.getMessage());
            return null;
        }
    }

    private User getUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));
    }

    private Analysis getAnalysisAndValidateOwnership(Long analysisId, Long userId) {
        return analysisRepository.findByIdAndUserId(analysisId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Analysis not found or does not belong to user"));
    }

    private ReportResponse toResponse(Report report) {
        return toResponse(report, null, null);
    }

    private ReportResponse toResponse(Report report, String emailStatus, String emailMessage) {
        return new ReportResponse(
                report.getId(),
                report.getReportName(),
                report.getReportType(),
                report.getGeneratedAt(),
                report.getFilePath(),
                report.getAnalysis().getId(),
                report.getCreatedAt(),
                emailStatus,
                emailMessage
        );
    }
}
