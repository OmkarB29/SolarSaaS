package com.mpc.auth.security.oauth2;

import com.mpc.auth.service.OAuthUserAccountService;
import com.mpc.user.domain.User;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;

@Service
public class GoogleOAuth2UserService extends DefaultOAuth2UserService {

    private final OAuthUserAccountService accountService;

    public GoogleOAuth2UserService(OAuthUserAccountService accountService) {
        this.accountService = accountService;
    }

    @Override
    public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
        OAuth2User oauth2User = super.loadUser(userRequest);
        String registrationId = userRequest.getClientRegistration().getRegistrationId();
        if (!"google".equalsIgnoreCase(registrationId)) {
            throw new OAuth2AuthenticationException(
                    new OAuth2Error("unsupported_provider", "Unsupported OAuth provider: " + registrationId, null),
                    "Unsupported OAuth provider");
        }

        Object emailVerifiedAttr = oauth2User.getAttribute("email_verified");
        Boolean emailVerified = emailVerifiedAttr instanceof Boolean b
                ? b
                : (emailVerifiedAttr != null && Boolean.parseBoolean(String.valueOf(emailVerifiedAttr)));

        User user = accountService.resolveOrProvisionGoogleUser(
                oauth2User.getAttribute("sub"),
                oauth2User.getAttribute("email"),
                emailVerified,
                oauth2User.getAttribute("name"),
                oauth2User.getAttribute("picture"),
                null
        );
        return new SolarScopeOAuth2User(oauth2User, user);
    }
}
