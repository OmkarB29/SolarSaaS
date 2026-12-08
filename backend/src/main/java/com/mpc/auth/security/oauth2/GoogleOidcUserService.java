package com.mpc.auth.security.oauth2;

import com.mpc.auth.service.OAuthUserAccountService;
import com.mpc.user.domain.User;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;

@Service
public class GoogleOidcUserService extends OidcUserService {

    private final OAuthUserAccountService accountService;

    public GoogleOidcUserService(OAuthUserAccountService accountService) {
        this.accountService = accountService;
    }

    @Override
    public OidcUser loadUser(OidcUserRequest userRequest) throws OAuth2AuthenticationException {
        OidcUser oidcUser = super.loadUser(userRequest);
        String registrationId = userRequest.getClientRegistration().getRegistrationId();
        if (!"google".equalsIgnoreCase(registrationId)) {
            throw new OAuth2AuthenticationException(
                    new OAuth2Error("unsupported_provider", "Unsupported OAuth provider: " + registrationId, null),
                    "Unsupported OAuth provider");
        }

        String issuer = oidcUser.getIdToken() != null && oidcUser.getIdToken().getIssuer() != null
                ? oidcUser.getIdToken().getIssuer().toString()
                : null;

        User user = accountService.resolveOrProvisionGoogleUser(
                oidcUser.getSubject(),
                oidcUser.getEmail(),
                oidcUser.getEmailVerified(),
                oidcUser.getFullName(),
                oidcUser.getPicture(),
                issuer
        );
        return new SolarScopeOAuth2User(oidcUser, user);
    }
}
