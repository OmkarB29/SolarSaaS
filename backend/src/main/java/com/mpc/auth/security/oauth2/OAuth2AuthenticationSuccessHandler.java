package com.mpc.auth.security.oauth2;

import com.mpc.auth.service.OAuthExchangeCodeService;
import com.mpc.auth.service.OAuthUserAccountService;
import com.mpc.user.domain.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.Optional;

@Component
public class OAuth2AuthenticationSuccessHandler extends SimpleUrlAuthenticationSuccessHandler {

    private final HttpCookieOAuth2AuthorizationRequestRepository cookieRepository;
    private final OAuthRedirectValidator redirectValidator;
    private final OAuthExchangeCodeService exchangeCodeService;
    private final OAuthUserAccountService accountService;

    public OAuth2AuthenticationSuccessHandler(
            HttpCookieOAuth2AuthorizationRequestRepository cookieRepository,
            OAuthRedirectValidator redirectValidator,
            OAuthExchangeCodeService exchangeCodeService,
            OAuthUserAccountService accountService) {
        this.cookieRepository = cookieRepository;
        this.redirectValidator = redirectValidator;
        this.exchangeCodeService = exchangeCodeService;
        this.accountService = accountService;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request,
                                        HttpServletResponse response,
                                        Authentication authentication) throws IOException {
        Optional<HttpCookieOAuth2AuthorizationRequestRepository.StoredOAuthContext> ctx =
                cookieRepository.consumeOAuthContext(request, response);
        cookieRepository.clearOAuthCookies(request, response);

        String targetBase = ctx
                .map(c -> redirectValidator.resolveValidatedRedirectUri(c.redirectUri()))
                .orElseGet(redirectValidator::getDefaultCallbackUri);
        boolean remember = ctx.map(HttpCookieOAuth2AuthorizationRequestRepository.StoredOAuthContext::remember).orElse(false);

        User user = resolveUser(authentication.getPrincipal());
        String exchangeCode = exchangeCodeService.createCode(user, remember);

        String redirectTarget = UriComponentsBuilder.fromUriString(targetBase)
                .queryParam("code", exchangeCode)
                .build()
                .toUriString();

        clearAuthenticationAttributes(request);
        getRedirectStrategy().sendRedirect(request, response, redirectTarget);
    }

    private User resolveUser(Object principal) {
        if (principal instanceof SolarScopeOAuth2User solarUser) {
            return solarUser.getUser();
        }
        if (principal instanceof OidcUser oidcUser) {
            String issuer = oidcUser.getIdToken() != null && oidcUser.getIdToken().getIssuer() != null
                    ? oidcUser.getIdToken().getIssuer().toString()
                    : null;
            return accountService.resolveOrProvisionGoogleUser(
                    oidcUser.getSubject(),
                    oidcUser.getEmail(),
                    oidcUser.getEmailVerified(),
                    oidcUser.getFullName(),
                    oidcUser.getPicture(),
                    issuer
            );
        }
        if (principal instanceof OAuth2User oauth2User) {
            Object emailVerifiedAttr = oauth2User.getAttribute("email_verified");
            Boolean emailVerified = emailVerifiedAttr instanceof Boolean b
                    ? b
                    : (emailVerifiedAttr != null && Boolean.parseBoolean(String.valueOf(emailVerifiedAttr)));
            return accountService.resolveOrProvisionGoogleUser(
                    oauth2User.getAttribute("sub"),
                    oauth2User.getAttribute("email"),
                    emailVerified,
                    oauth2User.getAttribute("name"),
                    oauth2User.getAttribute("picture"),
                    null
            );
        }
        throw new IllegalStateException("Unsupported OAuth2 principal type");
    }
}
