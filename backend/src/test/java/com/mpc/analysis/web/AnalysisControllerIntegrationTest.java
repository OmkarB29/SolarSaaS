package com.mpc.analysis.web;

import com.mpc.MpcApplication;
import com.mpc.analysis.repository.AnalysisRepository;
import com.mpc.user.repository.UserRepository;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup;

@SpringBootTest(classes = MpcApplication.class)
class AnalysisControllerIntegrationTest {

    @Autowired
    private AnalysisRepository analysisRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private com.mpc.proposal.repository.ProposalRepository proposalRepository;

    @Autowired
    private com.mpc.solar.repository.SolarPotentialRepository solarPotentialRepository;

    @Autowired
    private com.mpc.report.repository.ReportRepository reportRepository;

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private Filter springSecurityFilterChain;

    @Autowired
    private com.mpc.ai.repository.AIRecommendationRepository aiRecommendationRepository;

    private MockMvc mockMvc;

    @BeforeEach
    void setup() {
        mockMvc = webAppContextSetup(webApplicationContext)
                .addFilters(springSecurityFilterChain)
                .build();
        aiRecommendationRepository.deleteAll();
        proposalRepository.deleteAll();
        solarPotentialRepository.deleteAll();
        reportRepository.deleteAll();
        analysisRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void savesListsAndRestrictsAnalysisToOwner() throws Exception {
        String userAToken = registerAndLogin("User A", "user.a@example.com");
        String userBToken = registerAndLogin("User B", "user.b@example.com");

        String analysisResponse = mockMvc.perform(post("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "locationName": "Taj Mahal",
                                  "latitude": 27.1751,
                                  "longitude": 78.0421,
                                  "roofArea": 120.0,
                                  "estimatedPanels": 48,
                                  "monthlyGeneration": 404,
                                  "installationCost": 1032000,
                                  "roi": 18.4,
                                  "co2Reduction": 3975
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.locationName").value("Taj Mahal"))
                .andExpect(jsonPath("$.estimatedPanels").value(48))
                .andReturn()
                .getResponse()
                .getContentAsString();

        Long analysisId = extractLong(analysisResponse, "id");

        mockMvc.perform(get("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(analysisId));

        mockMvc.perform(get("/api/analysis/" + analysisId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locationName").value("Taj Mahal"));

        mockMvc.perform(get("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());

        mockMvc.perform(get("/api/analysis/" + analysisId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userBToken))
                .andExpect(status().isNotFound());

        // Duplicate analysis
        String dupResponse = mockMvc.perform(post("/api/analysis/" + analysisId + "/duplicate")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.locationName").value("Taj Mahal (Copy)"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        Long dupId = extractLong(dupResponse, "id");

        // Delete duplicated analysis
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/analysis/" + dupId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/analysis/" + dupId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isNotFound());
    }

    @Test
    void updatesExistingAnalysisWithoutDuplicatingAndIsolatesAcrossUsers() throws Exception {
        String userAToken = registerAndLogin("Owner A", "owner.a@example.com");
        String userBToken = registerAndLogin("Other B", "other.b@example.com");

        String createdJson = mockMvc.perform(post("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "locationName": "Pune Site",
                                  "latitude": 18.5204,
                                  "longitude": 73.8567,
                                  "roofArea": 588.0,
                                  "estimatedPanels": 235,
                                  "monthlyGeneration": 10096,
                                  "installationCost": 3075680,
                                  "roi": 33.5,
                                  "co2Reduction": 99344
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();

        Long originalId = extractLong(createdJson, "id");

        // Re-submitting with id updates the existing row instead of duplicating it
        mockMvc.perform(post("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "id": %d,
                                  "locationName": "Pune Site",
                                  "latitude": 18.5204,
                                  "longitude": 73.8567,
                                  "roofArea": 500.0,
                                  "estimatedPanels": 200,
                                  "monthlyGeneration": 8592,
                                  "installationCost": 2880000,
                                  "roi": 30.4,
                                  "co2Reduction": 84545
                                }
                                """.formatted(originalId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(originalId))
                .andExpect(jsonPath("$.roofArea").value(500.0));

        mockMvc.perform(get("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        // User B passing User A's analysis id creates User B's own isolated row without modifying User A's
        mockMvc.perform(post("/api/analysis")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "id": %d,
                                  "locationName": "User B Site",
                                  "latitude": 19.0760,
                                  "longitude": 72.8777,
                                  "roofArea": 250.0,
                                  "estimatedPanels": 100,
                                  "monthlyGeneration": 4200,
                                  "installationCost": 1500000,
                                  "roi": 28.0,
                                  "co2Reduction": 41000
                                }
                                """.formatted(originalId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(org.hamcrest.Matchers.not(originalId.intValue())));

        mockMvc.perform(get("/api/analysis/" + originalId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + userAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locationName").value("Pune Site"));
    }

    private String registerAndLogin(String name, String email) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "%s",
                                  "email": "%s",
                                  "password": "password123"
                                }
                                """.formatted(name, email)))
                .andExpect(status().isCreated());

        String loginResponse = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "password": "password123"
                                }
                                """.formatted(email)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        return extractString(loginResponse, "token");
    }

    private static String extractString(String json, String fieldName) {
        String marker = "\"" + fieldName + "\":\"";
        int start = json.indexOf(marker);
        if (start < 0) {
            throw new IllegalStateException("Field not found in response: " + fieldName);
        }
        start += marker.length();
        int end = json.indexOf('"', start);
        return json.substring(start, end);
    }

    private static Long extractLong(String json, String fieldName) {
        String marker = "\"" + fieldName + "\":";
        int start = json.indexOf(marker);
        if (start < 0) {
            throw new IllegalStateException("Field not found in response: " + fieldName);
        }
        start += marker.length();
        int end = json.indexOf(',', start);
        if (end < 0) {
            end = json.indexOf('}', start);
        }
        return Long.valueOf(json.substring(start, end));
    }
}
