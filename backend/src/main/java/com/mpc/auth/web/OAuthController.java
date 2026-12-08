package com.mpc.auth.web;

import com.mpc.auth.security.oauth2.HttpCookieOAuth2AuthorizationRequestRepository;
import com.mpc.auth.security.oauth2.OAuth2ClientConfig;
import com.mpc.auth.security.oauth2.OAuthRedirectValidator;
import com.mpc.auth.service.OAuthExchangeCodeService;
import com.mpc.auth.web.dto.OAuthExchangeRequest;
import com.mpc.auth.web.dto.OAuthExchangeResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.util.Map;

@RestController
@RequestMapping("/api/auth/oauth2")
public class OAuthController {

    private final OAuth2ClientConfig oauth2ClientConfig;
    private final OAuthRedirectValidator redirectValidator;
    private final HttpCookieOAuth2AuthorizationRequestRepository cookieRepository;
    private final OAuthExchangeCodeService exchangeCodeService;

    public OAuthController(OAuth2ClientConfig oauth2ClientConfig,
                           OAuthRedirectValidator redirectValidator,
                           HttpCookieOAuth2AuthorizationRequestRepository cookieRepository,
                           OAuthExchangeCodeService exchangeCodeService) {
        this.oauth2ClientConfig = oauth2ClientConfig;
        this.redirectValidator = redirectValidator;
        this.cookieRepository = cookieRepository;
        this.exchangeCodeService = exchangeCodeService;
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        return Map.of("googleEnabled", oauth2ClientConfig.isGoogleOAuthConfigured());
    }

    @GetMapping("/google")
    public void startGoogleAuth(@RequestParam(value = "redirect_uri", required = false) String redirectUri,
                                @RequestParam(value = "remember", defaultValue = "false") boolean remember,
                                HttpServletRequest request,
                                HttpServletResponse response) throws IOException {
        String validatedRedirectUri = redirectValidator.resolveValidatedRedirectUri(redirectUri);

        if (!oauth2ClientConfig.isGoogleOAuthConfigured()) {
            String errorRedirect = UriComponentsBuilder.fromUriString(validatedRedirectUri)
                    .queryParam("error", "oauth_not_configured")
                    .build()
                    .toUriString();
            response.sendRedirect(errorRedirect);
            return;
        }

        cookieRepository.saveOAuthContext(request, response, validatedRedirectUri, remember);
        response.sendRedirect(OAuth2ClientConfig.AUTHORIZATION_BASE_URI + "/google");
    }

    @PostMapping("/exchange")
    public ResponseEntity<OAuthExchangeResponse> exchange(@Valid @RequestBody OAuthExchangeRequest request) {
        return ResponseEntity.ok(exchangeCodeService.consumeCode(request.getCode()));
    }
}
