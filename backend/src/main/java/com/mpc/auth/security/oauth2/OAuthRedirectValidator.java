package com.mpc.auth.security.oauth2;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

@Component
public class OAuthRedirectValidator {

    private static final Logger log = LoggerFactory.getLogger(OAuthRedirectValidator.class);

    private final String defaultCallbackUri;
    private final List<URI> allowedOrigins;

    public OAuthRedirectValidator(
            @Value("${app.oauth2.frontend-url:http://localhost:5173}") String frontendUrl,
            @Value("${app.oauth2.allowed-redirect-uris:http://localhost:5173,http://localhost:5174,http://localhost:3000}") String allowedUrisCsv) {
        String normalizedFrontend = trimTrailingSlash(frontendUrl);
        this.defaultCallbackUri = normalizedFrontend + "/auth/oauth/callback";
        this.allowedOrigins = parseAllowedOrigins(normalizedFrontend, allowedUrisCsv);
    }

    public String getDefaultCallbackUri() {
        return defaultCallbackUri;
    }

    public String resolveValidatedRedirectUri(String candidate) {
        if (candidate == null || candidate.isBlank()) {
            return defaultCallbackUri;
        }
        String trimmed = candidate.trim();
        if (trimmed.startsWith("//")) {
            log.warn("[OAuthSecurity] Rejected protocol-relative redirect URI");
            return defaultCallbackUri;
        }

        try {
            URI parsed = URI.create(trimmed);
            String scheme = parsed.getScheme();
            String host = parsed.getHost();
            if (scheme == null || host == null || parsed.getRawUserInfo() != null || parsed.getFragment() != null) {
                log.warn("[OAuthSecurity] Rejected malformed redirect URI: {}", trimmed);
                return defaultCallbackUri;
            }
            String lowerScheme = scheme.toLowerCase(Locale.ROOT);
            if (!"http".equals(lowerScheme) && !"https".equals(lowerScheme)) {
                log.warn("[OAuthSecurity] Rejected non-HTTP redirect URI scheme: {}", lowerScheme);
                return defaultCallbackUri;
            }

            int port = effectivePort(lowerScheme, parsed.getPort());
            boolean originAllowed = allowedOrigins.stream().anyMatch(allowed ->
                    lowerScheme.equalsIgnoreCase(allowed.getScheme())
                            && host.equalsIgnoreCase(allowed.getHost())
                            && port == effectivePort(allowed.getScheme(), allowed.getPort()));

            if (!originAllowed) {
                log.warn("[OAuthSecurity] Rejected redirect URI outside allowlist: {}", trimmed);
                return defaultCallbackUri;
            }

            String path = parsed.getRawPath();
            if (path == null || path.isBlank() || "/".equals(path)) {
                path = "/auth/oauth/callback";
            } else if (!"/auth/oauth/callback".equals(path) && !"/login".equals(path)) {
                log.warn("[OAuthSecurity] Rejected unexpected redirect path: {}", path);
                return defaultCallbackUri;
            }

            StringBuilder cleanUri = new StringBuilder();
            cleanUri.append(lowerScheme).append("://").append(host.toLowerCase(Locale.ROOT));
            if (parsed.getPort() != -1) {
                cleanUri.append(':').append(parsed.getPort());
            }
            cleanUri.append(path);
            return cleanUri.toString();
        } catch (IllegalArgumentException ex) {
            log.warn("[OAuthSecurity] Rejected invalid redirect URI: {}", trimmed);
            return defaultCallbackUri;
        }
    }

    private static List<URI> parseAllowedOrigins(String defaultFrontendUrl, String csv) {
        List<String> rawEntries = Arrays.stream((defaultFrontendUrl + "," + csv).split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        return rawEntries.stream()
                .map(OAuthRedirectValidator::trimTrailingSlash)
                .map(URI::create)
                .filter(uri -> uri.getScheme() != null && uri.getHost() != null)
                .toList();
    }

    private static int effectivePort(String scheme, int port) {
        if (port != -1) {
            return port;
        }
        return "https".equalsIgnoreCase(scheme) ? 443 : 80;
    }

    private static String trimTrailingSlash(String value) {
        if (value == null) return "http://localhost:5173";
        return value.trim().replaceAll("/+$", "");
    }
}
