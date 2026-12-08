package com.mpc.auth.security.oauth2;

import com.mpc.user.domain.User;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.user.OAuth2User;

import java.util.Collection;
import java.util.List;
import java.util.Map;

public class SolarScopeOAuth2User implements OidcUser {

    private final OAuth2User delegate;
    private final OidcUser oidcDelegate;
    private final User user;
    private final List<GrantedAuthority> authorities;

    public SolarScopeOAuth2User(OidcUser oidcDelegate, User user) {
        this.delegate = oidcDelegate;
        this.oidcDelegate = oidcDelegate;
        this.user = user;
        this.authorities = List.of(new SimpleGrantedAuthority(user.getRole()));
    }

    public SolarScopeOAuth2User(OAuth2User oauth2Delegate, User user) {
        this.delegate = oauth2Delegate;
        this.oidcDelegate = oauth2Delegate instanceof OidcUser oidc ? oidc : null;
        this.user = user;
        this.authorities = List.of(new SimpleGrantedAuthority(user.getRole()));
    }

    public User getUser() {
        return user;
    }

    @Override
    public Map<String, Object> getClaims() {
        return oidcDelegate != null ? oidcDelegate.getClaims() : delegate.getAttributes();
    }

    @Override
    public OidcUserInfo getUserInfo() {
        return oidcDelegate != null ? oidcDelegate.getUserInfo() : null;
    }

    @Override
    public OidcIdToken getIdToken() {
        return oidcDelegate != null ? oidcDelegate.getIdToken() : null;
    }

    @Override
    public Map<String, Object> getAttributes() {
        return delegate.getAttributes();
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return authorities;
    }

    @Override
    public String getName() {
        return user.getEmail();
    }
}
