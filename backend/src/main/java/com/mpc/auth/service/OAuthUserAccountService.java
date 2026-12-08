package com.mpc.auth.service;

import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

@Service
public class OAuthUserAccountService {

    private static final Logger log = LoggerFactory.getLogger(OAuthUserAccountService.class);
    private static final Set<String> TRUSTED_GOOGLE_ISSUERS = Set.of(
            "https://accounts.google.com",
            "accounts.google.com"
    );
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final boolean linkVerifiedLocalUsers;

    public OAuthUserAccountService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.oauth2.link-verified-local-users:true}") boolean linkVerifiedLocalUsers) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.linkVerifiedLocalUsers = linkVerifiedLocalUsers;
    }

    @Transactional
    public User resolveOrProvisionGoogleUser(String sub,
                                            String email,
                                            Boolean emailVerified,
                                            String fullName,
                                            String avatarUrl,
                                            String issuer) {
        if (sub == null || sub.isBlank()) {
            throw oauthError("invalid_user_info", "Google identity did not include a subject identifier.");
        }
        if (email == null || email.isBlank()) {
            throw oauthError("invalid_user_info", "Google identity did not include an email address.");
        }
        if (!Boolean.TRUE.equals(emailVerified)) {
            throw oauthError("email_not_verified", "Your Google account email address must be verified.");
        }
        if (issuer != null && !issuer.isBlank() && !TRUSTED_GOOGLE_ISSUERS.contains(issuer.trim())) {
            throw oauthError("invalid_issuer", "Untrusted OpenID Connect token issuer.");
        }

        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        String sanitizedAvatar = sanitizeAvatarUrl(avatarUrl);

        // 1. Lookup existing Google-linked user by immutable Google subject ID
        Optional<User> bySub = userRepository.findByGoogleSub(sub.trim());
        if (bySub.isPresent()) {
            User existing = bySub.get();
            if (!existing.getEmail().equalsIgnoreCase(normalizedEmail)) {
                Optional<User> conflictingEmailUser = userRepository.findByEmailIgnoreCase(normalizedEmail);
                if (conflictingEmailUser.isPresent() && !conflictingEmailUser.get().getId().equals(existing.getId())) {
                    throw oauthError("account_linking_conflict",
                            "Google email conflicts with another registered SolarScope account.");
                }
                existing.setEmail(normalizedEmail);
            }
            if (sanitizedAvatar != null && !sanitizedAvatar.equals(existing.getAvatarUrl())) {
                existing.setAvatarUrl(sanitizedAvatar);
            }
            // Never automatically elevate roles on OAuth login
            return userRepository.save(existing);
        }

        // 2. Check for an existing account with matching email and apply explicit linking policy
        Optional<User> byEmail = userRepository.findByEmailIgnoreCase(normalizedEmail);
        if (byEmail.isPresent()) {
            User existing = byEmail.get();

            if (existing.getGoogleSub() != null && !existing.getGoogleSub().isBlank()
                    && !existing.getGoogleSub().equals(sub.trim())) {
                throw oauthError("account_linking_conflict",
                        "This email is already associated with a different Google account.");
            }

            // Protect privileged accounts from silent external OAuth linking
            if ("ROLE_ADMIN".equalsIgnoreCase(existing.getRole())) {
                log.warn("[OAuthSecurity] Blocked silent Google OAuth linking attempt onto ROLE_ADMIN account: {}",
                        normalizedEmail);
                throw oauthError("admin_account_linking_blocked",
                        "Administrator accounts cannot be linked automatically via Google Sign-In.");
            }

            if (!linkVerifiedLocalUsers) {
                throw oauthError("account_linking_disabled",
                        "An account with this email already exists. Please sign in with your password.");
            }

            existing.setGoogleSub(sub.trim());
            if ("LOCAL".equalsIgnoreCase(existing.getAuthProvider())) {
                existing.setAuthProvider("LOCAL_GOOGLE");
            }
            if (sanitizedAvatar != null && (existing.getAvatarUrl() == null || existing.getAvatarUrl().isBlank())) {
                existing.setAvatarUrl(sanitizedAvatar);
            }
            log.info("[OAuthAudit] Linked verified Google OIDC identity to existing standard user id={}",
                    existing.getId());
            return userRepository.save(existing);
        }

        // 3. Provision a brand-new Standard User account (ROLE_USER strictly enforced)
        User newUser = new User();
        newUser.setUsername(generateUniqueUsername(fullName, normalizedEmail));
        newUser.setEmail(normalizedEmail);
        newUser.setPasswordHash(passwordEncoder.encode(generateRandomUnusableSecret()));
        newUser.setRole("ROLE_USER");
        newUser.setAuthProvider("GOOGLE");
        newUser.setGoogleSub(sub.trim());
        newUser.setAvatarUrl(sanitizedAvatar);
        newUser.setAutoEmailReports(true);
        newUser.setPreferredLanguage("en");

        User saved = userRepository.save(newUser);
        log.info("[OAuthAudit] Created new Google OIDC standard user id={} role={}", saved.getId(), saved.getRole());
        return saved;
    }

    private String generateUniqueUsername(String fullName, String email) {
        String candidateBase = (fullName != null && !fullName.isBlank())
                ? fullName.trim().replaceAll("\\s+", " ")
                : email.substring(0, email.indexOf('@'));
        candidateBase = candidateBase.replaceAll("[^\\p{L}\\p{N} ._\\-]", "").trim();
        if (candidateBase.length() < 3) {
            String localPart = email.substring(0, email.indexOf('@')).replaceAll("[^a-zA-Z0-9._-]", "");
            candidateBase = localPart.length() >= 3 ? localPart : "solaruser";
        }
        if (candidateBase.length() > 85) {
            candidateBase = candidateBase.substring(0, 85).trim();
        }

        String candidate = candidateBase;
        int suffix = 1;
        while (userRepository.existsByUsername(candidate)) {
            candidate = candidateBase + "_" + suffix;
            suffix++;
        }
        return candidate;
    }

    private static String generateRandomUnusableSecret() {
        byte[] bytes = new byte[48];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sanitizeAvatarUrl(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        String trimmed = url.trim();
        if (trimmed.length() > 512 || !trimmed.startsWith("https://")) {
            return null;
        }
        return trimmed;
    }

    private static OAuth2AuthenticationException oauthError(String code, String description) {
        return new OAuth2AuthenticationException(new OAuth2Error(code, description, null), description);
    }
}
