package com.mpc.auth.security.oauth2;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Component
public class HttpCookieOAuth2AuthorizationRequestRepository
        implements AuthorizationRequestRepository<OAuth2AuthorizationRequest> {

    private static final Logger log = LoggerFactory.getLogger(HttpCookieOAuth2AuthorizationRequestRepository.class);

    public static final String OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME = "SOLARSCOPE_OAUTH2_AUTH_REQ";
    public static final String OAUTH2_CONTEXT_COOKIE_NAME = "SOLARSCOPE_OAUTH2_CTX";
    private static final int COOKIE_EXPIRE_SECONDS = 180;
    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final ObjectMapper objectMapper;
    private final byte[] signingKeyBytes;

    public HttpCookieOAuth2AuthorizationRequestRepository(
            ObjectMapper objectMapper,
            @Value("${app.oauth2.cookie-signing-secret:${app.jwt.secret}}") String signingSecret) {
        this.objectMapper = objectMapper;
        this.signingKeyBytes = deriveSigningKey(signingSecret);
    }

    @Override
    public OAuth2AuthorizationRequest loadAuthorizationRequest(HttpServletRequest request) {
        return readSignedCookie(request, OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME, StoredAuthRequest.class)
                .map(StoredAuthRequest::toOAuth2AuthorizationRequest)
                .orElse(null);
    }

    @Override
    public void saveAuthorizationRequest(OAuth2AuthorizationRequest authorizationRequest,
                                         HttpServletRequest request,
                                         HttpServletResponse response) {
        if (authorizationRequest == null) {
            expireCookie(request, response, OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME);
            return;
        }
        StoredAuthRequest payload = StoredAuthRequest.from(authorizationRequest);
        writeSignedCookie(request, response, OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME, payload, COOKIE_EXPIRE_SECONDS);
    }

    @Override
    public OAuth2AuthorizationRequest removeAuthorizationRequest(HttpServletRequest request,
                                                                 HttpServletResponse response) {
        OAuth2AuthorizationRequest authRequest = loadAuthorizationRequest(request);
        expireCookie(request, response, OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME);
        return authRequest;
    }

    public void saveOAuthContext(HttpServletRequest request,
                                 HttpServletResponse response,
                                 String redirectUri,
                                 boolean remember) {
        StoredOAuthContext context = new StoredOAuthContext(redirectUri, remember);
        writeSignedCookie(request, response, OAUTH2_CONTEXT_COOKIE_NAME, context, COOKIE_EXPIRE_SECONDS);
    }

    public Optional<StoredOAuthContext> consumeOAuthContext(HttpServletRequest request,
                                                            HttpServletResponse response) {
        Optional<StoredOAuthContext> ctx = readSignedCookie(request, OAUTH2_CONTEXT_COOKIE_NAME, StoredOAuthContext.class);
        expireCookie(request, response, OAUTH2_CONTEXT_COOKIE_NAME);
        return ctx;
    }

    public void clearOAuthCookies(HttpServletRequest request, HttpServletResponse response) {
        expireCookie(request, response, OAUTH2_AUTHORIZATION_REQUEST_COOKIE_NAME);
        expireCookie(request, response, OAUTH2_CONTEXT_COOKIE_NAME);
    }

    private <T> void writeSignedCookie(HttpServletRequest request,
                                       HttpServletResponse response,
                                       String name,
                                       T value,
                                       int maxAgeSeconds) {
        try {
            byte[] jsonBytes = objectMapper.writeValueAsBytes(value);
            String payloadB64 = Base64.getUrlEncoder().withoutPadding().encodeToString(jsonBytes);
            String signatureB64 = computeHmac(payloadB64);
            String signedValue = payloadB64 + "." + signatureB64;

            ResponseCookie cookie = ResponseCookie.from(name, signedValue)
                    .httpOnly(true)
                    .secure(isSecureRequest(request))
                    .sameSite("Lax")
                    .path("/")
                    .maxAge(Duration.ofSeconds(maxAgeSeconds))
                    .build();
            response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize OAuth2 state cookie", ex);
        }
    }

    private <T> Optional<T> readSignedCookie(HttpServletRequest request, String name, Class<T> type) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (!name.equals(cookie.getName())) {
                continue;
            }
            String value = cookie.getValue();
            if (value == null || value.isBlank()) {
                return Optional.empty();
            }
            String[] parts = value.split("\\.", 2);
            if (parts.length != 2) {
                log.warn("[OAuthSecurity] Malformed OAuth2 state cookie ignored: {}", name);
                return Optional.empty();
            }
            String payloadB64 = parts[0];
            String providedSig = parts[1];
            String expectedSig = computeHmac(payloadB64);
            if (!MessageDigest.isEqual(
                    providedSig.getBytes(StandardCharsets.UTF_8),
                    expectedSig.getBytes(StandardCharsets.UTF_8))) {
                log.warn("[OAuthSecurity] Tampered OAuth2 state cookie rejected: {}", name);
                return Optional.empty();
            }
            try {
                byte[] decoded = Base64.getUrlDecoder().decode(payloadB64);
                return Optional.of(objectMapper.readValue(decoded, type));
            } catch (Exception ex) {
                log.warn("[OAuthSecurity] Invalid OAuth2 state cookie payload ignored: {}", name);
                return Optional.empty();
            }
        }
        return Optional.empty();
    }

    private void expireCookie(HttpServletRequest request, HttpServletResponse response, String name) {
        ResponseCookie cookie = ResponseCookie.from(name, "")
                .httpOnly(true)
                .secure(isSecureRequest(request))
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ZERO)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String computeHmac(String data) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            mac.init(new SecretKeySpec(signingKeyBytes, HMAC_ALGORITHM));
            byte[] signature = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(signature);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Failed to sign OAuth2 cookie", ex);
        }
    }

    private static byte[] deriveSigningKey(String secret) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return digest.digest(("oauth2-cookie:" + secret).getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Failed to derive OAuth2 cookie signing key", ex);
        }
    }

    private static boolean isSecureRequest(HttpServletRequest request) {
        if (request.isSecure()) {
            return true;
        }
        String forwardedProto = request.getHeader("X-Forwarded-Proto");
        return "https".equalsIgnoreCase(forwardedProto);
    }

    public record StoredOAuthContext(String redirectUri, boolean remember) {
    }

    public static class StoredAuthRequest {
        private String authorizationUri;
        private String clientId;
        private String redirectUri;
        private Set<String> scopes;
        private String state;
        private String authorizationRequestUri;
        private Map<String, Object> additionalParameters;
        private Map<String, Object> attributes;

        public StoredAuthRequest() {
        }

        public static StoredAuthRequest from(OAuth2AuthorizationRequest authRequest) {
            StoredAuthRequest dto = new StoredAuthRequest();
            dto.authorizationUri = authRequest.getAuthorizationUri();
            dto.clientId = authRequest.getClientId();
            dto.redirectUri = authRequest.getRedirectUri();
            dto.scopes = authRequest.getScopes() != null ? new LinkedHashSet<>(authRequest.getScopes()) : Set.of();
            dto.state = authRequest.getState();
            dto.authorizationRequestUri = authRequest.getAuthorizationRequestUri();
            dto.additionalParameters = authRequest.getAdditionalParameters() != null
                    ? new HashMap<>(authRequest.getAdditionalParameters())
                    : Map.of();
            dto.attributes = authRequest.getAttributes() != null
                    ? new HashMap<>(authRequest.getAttributes())
                    : Map.of();
            return dto;
        }

        public OAuth2AuthorizationRequest toOAuth2AuthorizationRequest() {
            return OAuth2AuthorizationRequest.authorizationCode()
                    .authorizationUri(authorizationUri)
                    .clientId(clientId)
                    .redirectUri(redirectUri)
                    .scopes(scopes)
                    .state(state)
                    .authorizationRequestUri(authorizationRequestUri)
                    .additionalParameters(additionalParameters)
                    .attributes(attrs -> {
                        if (attributes != null) {
                            attrs.putAll(attributes);
                        }
                    })
                    .build();
        }

        public String getAuthorizationUri() { return authorizationUri; }
        public void setAuthorizationUri(String authorizationUri) { this.authorizationUri = authorizationUri; }
        public String getClientId() { return clientId; }
        public void setClientId(String clientId) { this.clientId = clientId; }
        public String getRedirectUri() { return redirectUri; }
        public void setRedirectUri(String redirectUri) { this.redirectUri = redirectUri; }
        public Set<String> getScopes() { return scopes; }
        public void setScopes(Set<String> scopes) { this.scopes = scopes; }
        public String getState() { return state; }
        public void setState(String state) { this.state = state; }
        public String getAuthorizationRequestUri() { return authorizationRequestUri; }
        public void setAuthorizationRequestUri(String authorizationRequestUri) { this.authorizationRequestUri = authorizationRequestUri; }
        public Map<String, Object> getAdditionalParameters() { return additionalParameters; }
        public void setAdditionalParameters(Map<String, Object> additionalParameters) { this.additionalParameters = additionalParameters; }
        public Map<String, Object> getAttributes() { return attributes; }
        public void setAttributes(Map<String, Object> attributes) { this.attributes = attributes; }
    }
}
