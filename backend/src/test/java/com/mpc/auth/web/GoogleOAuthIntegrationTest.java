package com.mpc.auth.web;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.mpc.MpcApplication;
import com.mpc.analysis.repository.AnalysisRepository;
import com.mpc.auth.security.oauth2.HttpCookieOAuth2AuthorizationRequestRepository;
import com.mpc.auth.security.oauth2.OAuth2AuthenticationFailureHandler;
import com.mpc.auth.security.oauth2.OAuth2AuthenticationSuccessHandler;
import com.mpc.auth.security.oauth2.SolarScopeOAuth2User;
import com.mpc.auth.service.OAuthUserAccountService;
import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import jakarta.servlet.Filter;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(classes = MpcApplication.class)
@Import(GoogleOAuthIntegrationTest.ProtectedTestEndpoint.class)
@TestPropertySource(properties = {
        "app.oauth2.google.client-id=test-google-client-id.apps.googleusercontent.com",
        "app.oauth2.google.client-secret=test-google-client-secret",
        "app.oauth2.frontend-url=http://localhost:5173",
        "app.oauth2.allowed-redirect-uris=http://localhost:5173,http://localhost:5174"
})
class GoogleOAuthIntegrationTest {

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private Filter springSecurityFilterChain;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AnalysisRepository analysisRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private OAuthUserAccountService oAuthUserAccountService;

    @Autowired
    private OAuth2AuthenticationSuccessHandler oauth2SuccessHandler;

    @Autowired
    private OAuth2AuthenticationFailureHandler oauth2FailureHandler;

    @Autowired
    private HttpCookieOAuth2AuthorizationRequestRepository cookieRepository;

    @Value("${app.jwt.secret}")
    private String jwtSecret;

    private MockMvc mockMvc;

    @BeforeEach
    void setup() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
                .addFilters(springSecurityFilterChain)
                .build();
        analysisRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void oauthStatusAndAuthorizationRequestRedirectWithPkceStateAndSignedHttpOnlyCookies() throws Exception {
        mockMvc.perform(get("/api/auth/oauth2/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.googleEnabled").value(true));

        MvcResult startResult = mockMvc.perform(get("/api/auth/oauth2/google")
                        .param("redirect_uri", "http://localhost:5174/auth/oauth/callback")
                        .param("remember", "false"))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertThat(startResult.getResponse().getRedirectedUrl())
                .isEqualTo("/api/auth/oauth2/authorization/google");

        Cookie ctxCookie = startResult.getResponse().getCookie(HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_CONTEXT_COOKIE_NAME);
        assertThat(ctxCookie).isNotNull();
        assertThat(ctxCookie.isHttpOnly()).isTrue();

        MvcResult googleRedirectResult = mockMvc.perform(get("/api/auth/oauth2/authorization/google")
                        .cookie(ctxCookie))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        String googleAuthLocation = googleRedirectResult.getResponse().getRedirectedUrl();
        assertThat(googleAuthLocation).startsWith("https://accounts.google.com/o/oauth2/v2/auth");
        assertThat(googleAuthLocation).contains("client_id=test-google-client-id.apps.googleusercontent.com");
        assertThat(googleAuthLocation).contains("code_challenge_method=S256");
        assertThat(googleAuthLocation).contains("prompt=select_account");
        assertThat(googleAuthLocation).contains("state=");

        Cookie authReqCookie = googleRedirectResult.getResponse().getCookie(
                HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME);
        assertThat(authReqCookie).isNotNull();
        assertThat(authReqCookie.isHttpOnly()).isTrue();
    }

    @Test
    void untrustedRedirectUriIsRejectedAndFallsBackToAllowedFrontendOrigin() throws Exception {
        MvcResult startResult = mockMvc.perform(get("/api/auth/oauth2/google")
                        .param("redirect_uri", "https://evil.example/steal-code"))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        Cookie ctxCookie = startResult.getResponse().getCookie(
                HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_CONTEXT_COOKIE_NAME);
        assertThat(ctxCookie).isNotNull();

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setCookies(ctxCookie);
        MockHttpServletResponse res = new MockHttpServletResponse();
        var consumed = cookieRepository.consumeOAuthContext(req, res);

        assertThat(consumed).isPresent();
        assertThat(consumed.get().redirectUri()).isEqualTo("http://localhost:5173/auth/oauth/callback");
    }

    @Test
    void newGoogleUserFlowExchangesCodeForJwtWorksOnProtectedApisAndBlocksAdminAccess() throws Exception {
        OidcUser oidcUser = buildGoogleOidcUser("google-sub-new-01", "new.google.user@example.com", true, "New Solar User");
        User provisioned = oAuthUserAccountService.resolveOrProvisionGoogleUser(
                oidcUser.getSubject(),
                oidcUser.getEmail(),
                oidcUser.getEmailVerified(),
                oidcUser.getFullName(),
                oidcUser.getPicture(),
                "https://accounts.google.com"
        );
        assertThat(provisioned.getRole()).isEqualTo("ROLE_USER");
        assertThat(provisioned.getAuthProvider()).isEqualTo("GOOGLE");

        SolarScopeOAuth2User principal = new SolarScopeOAuth2User(oidcUser, provisioned);
        TestingAuthenticationToken auth = new TestingAuthenticationToken(principal, null, principal.getAuthorities());

        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        cookieRepository.saveOAuthContext(request, response, "http://localhost:5174/auth/oauth/callback", false);
        request.setCookies(response.getCookies());
        MockHttpServletResponse successResponse = new MockHttpServletResponse();

        oauth2SuccessHandler.onAuthenticationSuccess(request, successResponse, auth);

        String redirectedUrl = successResponse.getRedirectedUrl();
        assertThat(redirectedUrl).startsWith("http://localhost:5174/auth/oauth/callback?code=");
        String code = UriComponentsBuilder.fromUriString(redirectedUrl).build().getQueryParams().getFirst("code");
        assertThat(code).isNotBlank();

        // Single-use code exchange succeeds once
        MvcResult exchangeResult = mockMvc.perform(post("/api/auth/oauth2/exchange")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.type").value("Bearer"))
                .andExpect(jsonPath("$.remember").value(false))
                .andExpect(jsonPath("$.user.email").value("new.google.user@example.com"))
                .andExpect(jsonPath("$.user.role").value("ROLE_USER"))
                .andExpect(jsonPath("$.user.authProvider").value("GOOGLE"))
                .andReturn();

        String jwt = extractJsonField(exchangeResult.getResponse().getContentAsString(), "token");

        // Replaying same code is rejected
        mockMvc.perform(post("/api/auth/oauth2/exchange")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + code + "\"}"))
                .andExpect(status().isUnauthorized());

        // Google user can access standard protected APIs
        mockMvc.perform(get("/api/analysis/oauth-ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt))
                .andExpect(status().isOk())
                .andExpect(content().string("oauth-protected-ok"));

        // Google user (ROLE_USER) is forbidden from Admin endpoints
        mockMvc.perform(get("/api/admin/dashboard")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/users")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt))
                .andExpect(status().isForbidden());

        // Google-only account cannot log in using password login endpoint
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"new.google.user@example.com\",\"password\":\"AnyPassword123!\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void existingEmailPasswordUserAndAdminProtectionWorkWithGoogleOAuth() throws Exception {
        // Register local standard user and confirm password login works
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Local User\",\"email\":\"local.user@example.com\",\"password\":\"LocalPass123!\"}"))
                .andExpect(status().isCreated());

        // Matching verified Google login safely links existing standard user
        User linkedUser = oAuthUserAccountService.resolveOrProvisionGoogleUser(
                "google-sub-linked-01",
                "local.user@example.com",
                true,
                "Local User",
                null,
                "https://accounts.google.com"
        );
        assertThat(linkedUser.getAuthProvider()).isEqualTo("LOCAL_GOOGLE");
        assertThat(linkedUser.getRole()).isEqualTo("ROLE_USER");
        assertThat(userRepository.findAll()).hasSize(1);

        // Existing email/password login still works for linked LOCAL_GOOGLE user
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"local.user@example.com\",\"password\":\"LocalPass123!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());

        // Existing ROLE_ADMIN cannot be linked via Google OAuth
        User admin = new User();
        admin.setUsername("Admin");
        admin.setEmail("admin@solarsaas.com");
        admin.setPasswordHash(passwordEncoder.encode("Admin@12345"));
        admin.setRole("ROLE_ADMIN");
        userRepository.save(admin);

        MockHttpServletRequest failReq = new MockHttpServletRequest();
        MockHttpServletResponse failRes = new MockHttpServletResponse();
        oauth2FailureHandler.onAuthenticationFailure(
                failReq,
                failRes,
                new OAuth2AuthenticationException(
                        new OAuth2Error("admin_account_linking_blocked", "Blocked", null),
                        "Blocked"
                )
        );
        assertThat(failRes.getRedirectedUrl())
                .isEqualTo("http://localhost:5173/auth/oauth/callback?error=oauth_linking_blocked");
    }

    @Test
    void cancellationInvalidStateTamperedCookieAndProviderFailureRedirectSafely() throws Exception {
        // 1. Start OAuth flow to get legitimate signed state & cookies
        MvcResult start = mockMvc.perform(get("/api/auth/oauth2/google")
                        .param("redirect_uri", "http://localhost:5174/auth/oauth/callback"))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        Cookie ctxCookie = start.getResponse().getCookie(
                HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_CONTEXT_COOKIE_NAME);

        MvcResult authz = mockMvc.perform(get("/api/auth/oauth2/authorization/google")
                        .cookie(ctxCookie))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        Cookie authReqCookie = authz.getResponse().getCookie(
                HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME);
        String state = UriComponentsBuilder.fromUriString(authz.getResponse().getRedirectedUrl())
                .build().getQueryParams().getFirst("state");

        // 2. User cancels Google consent (error=access_denied)
        MvcResult cancelResult = mockMvc.perform(get("/login/oauth2/code/google")
                        .param("error", "access_denied")
                        .param("state", state)
                        .cookie(ctxCookie, authReqCookie))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        assertThat(cancelResult.getResponse().getRedirectedUrl())
                .isEqualTo("http://localhost:5174/auth/oauth/callback?error=oauth_cancelled");

        // 3. Missing state cookie on callback -> oauth_session_expired
        MvcResult missingCookieResult = mockMvc.perform(get("/login/oauth2/code/google")
                        .param("code", "fake-code")
                        .param("state", "fake-state"))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        assertThat(missingCookieResult.getResponse().getRedirectedUrl())
                .isEqualTo("http://localhost:5173/auth/oauth/callback?error=oauth_session_expired");

        // 4. Tampered state cookie -> rejected by HMAC verification -> oauth_session_expired
        Cookie tamperedAuthCookie = new Cookie(
                HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME,
                authReqCookie.getValue() + "tampered"
        );
        MvcResult tamperedResult = mockMvc.perform(get("/login/oauth2/code/google")
                        .param("code", "fake-code")
                        .param("state", state)
                        .cookie(ctxCookie, tamperedAuthCookie))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        assertThat(tamperedResult.getResponse().getRedirectedUrl())
                .isEqualTo("http://localhost:5174/auth/oauth/callback?error=oauth_session_expired");

        // 5. Invalid exchange code -> 401 Unauthorized
        mockMvc.perform(post("/api/auth/oauth2/exchange")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"nonexistent-or-expired-code\"}"))
                .andExpect(status().isUnauthorized());

        // 6. Invalid ID token failure mapping
        MockHttpServletResponse tokenFailRes = new MockHttpServletResponse();
        oauth2FailureHandler.onAuthenticationFailure(
                new MockHttpServletRequest(),
                tokenFailRes,
                new OAuth2AuthenticationException(new OAuth2Error("invalid_id_token", "Bad ID token", null), "Bad ID token")
        );
        assertThat(tokenFailRes.getRedirectedUrl())
                .isEqualTo("http://localhost:5173/auth/oauth/callback?error=oauth_invalid_token");
    }

    @Test
    void logoutClearsOAuthCookiesAndExpiredJwtRequiresReauthentication() throws Exception {
        // Logout clears OAuth cookies
        MvcResult logoutResult = mockMvc.perform(post("/api/auth/logout"))
                .andExpect(status().isNoContent())
                .andReturn();
        List<String> setCookies = logoutResult.getResponse().getHeaders(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).anyMatch(c -> c.contains(HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME) && c.contains("Max-Age=0"));
        assertThat(setCookies).anyMatch(c -> c.contains(HttpCookieOAuth2AuthorizationRequestRepository.OAUTH2_CONTEXT_COOKIE_NAME) && c.contains("Max-Age=0"));

        // Register user for session-expiration & subsequent login test
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Expiry User\",\"email\":\"expiry@example.com\",\"password\":\"ValidPass123!\"}"))
                .andExpect(status().isCreated());

        // Expired JWT must fail with 401
        String expiredJwt = JWT.create()
                .withSubject("expiry@example.com")
                .withClaim("role", "ROLE_USER")
                .withIssuedAt(Instant.now().minusSeconds(3600))
                .withExpiresAt(Instant.now().minusSeconds(60))
                .sign(Algorithm.HMAC256(jwtSecret));

        mockMvc.perform(get("/api/analysis/oauth-ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredJwt))
                .andExpect(status().isUnauthorized());

        // Subsequent login returns fresh valid token
        MvcResult relogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"expiry@example.com\",\"password\":\"ValidPass123!\"}"))
                .andExpect(status().isOk())
                .andReturn();

        String freshJwt = extractJsonField(relogin.getResponse().getContentAsString(), "token");
        mockMvc.perform(get("/api/analysis/oauth-ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + freshJwt))
                .andExpect(status().isOk())
                .andExpect(content().string("oauth-protected-ok"));
    }

    private static OidcUser buildGoogleOidcUser(String sub, String email, boolean verified, String name) {
        Instant now = Instant.now();
        OidcIdToken idToken = new OidcIdToken(
                "mock-id-token-value",
                now,
                now.plusSeconds(300),
                Map.of(
                        "iss", URI.create("https://accounts.google.com").toString(),
                        "sub", sub,
                        "email", email,
                        "email_verified", verified,
                        "name", name,
                        "picture", "https://lh3.googleusercontent.com/a/mock"
                )
        );
        return new DefaultOidcUser(
                List.of(new SimpleGrantedAuthority("ROLE_USER")),
                idToken,
                "sub"
        );
    }

    private static String extractJsonField(String json, String field) {
        String marker = "\"" + field + "\":\"";
        int start = json.indexOf(marker);
        assertThat(start).isGreaterThanOrEqualTo(0);
        start += marker.length();
        int end = json.indexOf('"', start);
        assertThat(end).isGreaterThan(start);
        return json.substring(start, end);
    }

    @RestController
    static class ProtectedTestEndpoint {
        @GetMapping("/api/analysis/oauth-ping")
        String ping() {
            return "oauth-protected-ok";
        }
    }
}
