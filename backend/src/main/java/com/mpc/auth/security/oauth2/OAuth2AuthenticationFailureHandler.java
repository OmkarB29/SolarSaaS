package com.mpc.auth.security.oauth2;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationFailureHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.Optional;

@Component
public class OAuth2AuthenticationFailureHandler extends SimpleUrlAuthenticationFailureHandler {

    private static final Logger log = LoggerFactory.getLogger(OAuth2AuthenticationFailureHandler.class);

    private final HttpCookieOAuth2AuthorizationRequestRepository cookieRepository;
    private final OAuthRedirectValidator redirectValidator;

    public OAuth2AuthenticationFailureHandler(
            HttpCookieOAuth2AuthorizationRequestRepository cookieRepository,
            OAuthRedirectValidator redirectValidator) {
        this.cookieRepository = cookieRepository;
        this.redirectValidator = redirectValidator;
    }

    @Override
    public void onAuthenticationFailure(HttpServletRequest request,
                                        HttpServletResponse response,
                                        AuthenticationException exception) throws IOException {
        Optional<HttpCookieOAuth2AuthorizationRequestRepository.StoredOAuthContext> ctx =
                cookieRepository.consumeOAuthContext(request, response);
        cookieRepository.clearOAuthCookies(request, response);

        String targetBase = ctx
                .map(c -> redirectValidator.resolveValidatedRedirectUri(c.redirectUri()))
                .orElseGet(redirectValidator::getDefaultCallbackUri);

        String errorCode = mapSafeErrorCode(exception);
        log.warn("[OAuth2] Google authentication failed: mappedCode={}, rawMessage={}", errorCode, exception.getMessage());

        String redirectTarget = UriComponentsBuilder.fromUriString(targetBase)
                .queryParam("error", errorCode)
                .build()
                .toUriString();

        getRedirectStrategy().sendRedirect(request, response, redirectTarget);
    }

    static String mapSafeErrorCode(AuthenticationException exception) {
        if (!(exception instanceof OAuth2AuthenticationException oauthEx) || oauthEx.getError() == null) {
            return "oauth_failed";
        }
        String code = oauthEx.getError().getErrorCode();
        if (code == null) {
            return "oauth_failed";
        }
        return switch (code) {
            case "access_denied" -> "oauth_cancelled";
            case "authorization_request_not_found", "invalid_state_parameter" -> "oauth_session_expired";
            case "email_not_verified" -> "oauth_email_unverified";
            case "admin_account_linking_blocked", "account_linking_conflict", "account_linking_disabled" ->
                    "oauth_linking_blocked";
            case "invalid_id_token", "invalid_token", "invalid_nonce", "invalid_issuer", "invalid_signature" ->
                    "oauth_invalid_token";
            case "oauth_not_configured" -> "oauth_not_configured";
            default -> "oauth_failed";
        };
    }
}
