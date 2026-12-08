package com.mpc.auth.security.oauth2;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;

@Configuration
public class OAuth2ClientConfig {

    private static final Logger log = LoggerFactory.getLogger(OAuth2ClientConfig.class);
    public static final String AUTHORIZATION_BASE_URI = "/api/auth/oauth2/authorization";

    private final String googleClientId;
    private final String googleClientSecret;
    private final String googleRedirectUri;

    public OAuth2ClientConfig(
            @Value("${app.oauth2.google.client-id:}") String googleClientId,
            @Value("${app.oauth2.google.client-secret:}") String googleClientSecret,
            @Value("${app.oauth2.google.redirect-uri:{baseUrl}/login/oauth2/code/{registrationId}}") String googleRedirectUri) {
        this.googleClientId = googleClientId != null ? googleClientId.trim() : "";
        this.googleClientSecret = googleClientSecret != null ? googleClientSecret.trim() : "";
        this.googleRedirectUri = googleRedirectUri != null ? googleRedirectUri.trim() : "{baseUrl}/login/oauth2/code/{registrationId}";
    }

    public boolean isGoogleOAuthConfigured() {
        return !googleClientId.isEmpty()
                && !googleClientSecret.isEmpty()
                && !googleClientId.startsWith("your-")
                && !googleClientSecret.startsWith("your-");
    }

    @Bean
    public ClientRegistrationRepository clientRegistrationRepository() {
        if (!isGoogleOAuthConfigured()) {
            log.info("[OAuth2] Google OAuth2 credentials are not set (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Google Sign-In endpoint will remain disabled until configured.");
            return registrationId -> null;
        }

        ClientRegistration googleRegistration = CommonOAuth2Provider.GOOGLE.getBuilder("google")
                .clientId(googleClientId)
                .clientSecret(googleClientSecret)
                .redirectUri(googleRedirectUri)
                .scope("openid", "profile", "email")
                .build();

        log.info("[OAuth2] Google OAuth2 / OIDC client registration initialized.");
        return new InMemoryClientRegistrationRepository(googleRegistration);
    }

    @Bean
    public OAuth2AuthorizationRequestResolver oauth2AuthorizationRequestResolver(
            ClientRegistrationRepository clientRegistrationRepository) {
        DefaultOAuth2AuthorizationRequestResolver resolver =
                new DefaultOAuth2AuthorizationRequestResolver(clientRegistrationRepository, AUTHORIZATION_BASE_URI);
        resolver.setAuthorizationRequestCustomizer(builder -> {
            OAuth2AuthorizationRequestCustomizers.withPkce().accept(builder);
            builder.additionalParameters(params -> params.put("prompt", "select_account"));
        });
        return resolver;
    }
}
