package com.mpc.auth.service;

import com.mpc.analysis.repository.AnalysisRepository;
import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Transactional
class OAuthUserAccountServiceTest {

    @Autowired
    private OAuthUserAccountService accountService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AnalysisRepository analysisRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void clean() {
        analysisRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void newGoogleUserIsCreatedWithStandardUserRoleAndUniqueUsername() {
        User existingSameName = new User();
        existingSameName.setUsername("Ada Lovelace");
        existingSameName.setEmail("other@example.com");
        existingSameName.setPasswordHash(passwordEncoder.encode("StrongPass123!"));
        userRepository.save(existingSameName);

        User created = accountService.resolveOrProvisionGoogleUser(
                "google-sub-001",
                "Ada@Example.com",
                true,
                "Ada Lovelace",
                "https://lh3.googleusercontent.com/a/avatar",
                "https://accounts.google.com"
        );

        assertThat(created.getId()).isNotNull();
        assertThat(created.getEmail()).isEqualTo("ada@example.com");
        assertThat(created.getRole()).isEqualTo("ROLE_USER");
        assertThat(created.getAuthProvider()).isEqualTo("GOOGLE");
        assertThat(created.getGoogleSub()).isEqualTo("google-sub-001");
        assertThat(created.getUsername()).isEqualTo("Ada Lovelace_1");
        assertThat(created.getAvatarUrl()).isEqualTo("https://lh3.googleusercontent.com/a/avatar");
        assertThat(created.getPasswordHash()).isNotBlank();
    }

    @Test
    void existingGoogleUserAuthenticatesWithoutDuplicateAccounts() {
        User first = accountService.resolveOrProvisionGoogleUser(
                "google-sub-123",
                "solar.engineer@example.com",
                true,
                "Solar Engineer",
                "https://lh3.googleusercontent.com/a/1",
                "https://accounts.google.com"
        );

        User second = accountService.resolveOrProvisionGoogleUser(
                "google-sub-123",
                "solar.engineer@example.com",
                true,
                "Solar Engineer",
                "https://lh3.googleusercontent.com/a/2",
                "https://accounts.google.com"
        );

        assertThat(second.getId()).isEqualTo(first.getId());
        assertThat(second.getRole()).isEqualTo("ROLE_USER");
        assertThat(second.getAvatarUrl()).isEqualTo("https://lh3.googleusercontent.com/a/2");
        assertThat(userRepository.count()).isEqualTo(1);
    }

    @Test
    void existingLocalStandardUserWithVerifiedEmailLinksSafelyWithoutRoleElevation() {
        User localUser = new User();
        localUser.setUsername("Local Analyst");
        localUser.setEmail("analyst@example.com");
        localUser.setPasswordHash(passwordEncoder.encode("Analyst@123"));
        localUser.setRole("ROLE_USER");
        localUser.setAuthProvider("LOCAL");
        localUser = userRepository.save(localUser);

        User linked = accountService.resolveOrProvisionGoogleUser(
                "google-sub-456",
                "analyst@example.com",
                true,
                "Local Analyst",
                "https://lh3.googleusercontent.com/a/analyst",
                "https://accounts.google.com"
        );

        assertThat(linked.getId()).isEqualTo(localUser.getId());
        assertThat(linked.getRole()).isEqualTo("ROLE_USER");
        assertThat(linked.getAuthProvider()).isEqualTo("LOCAL_GOOGLE");
        assertThat(linked.getGoogleSub()).isEqualTo("google-sub-456");
        assertThat(userRepository.count()).isEqualTo(1);
    }

    @Test
    void existingAdminAccountCannotBeSilentlyLinkedViaGoogleOAuth() {
        User admin = new User();
        admin.setUsername("Admin");
        admin.setEmail("admin@solarsaas.com");
        admin.setPasswordHash(passwordEncoder.encode("Admin@12345"));
        admin.setRole("ROLE_ADMIN");
        admin.setAuthProvider("LOCAL");
        userRepository.save(admin);

        assertThatThrownBy(() -> accountService.resolveOrProvisionGoogleUser(
                "google-sub-admin-attempt",
                "admin@solarsaas.com",
                true,
                "Admin",
                null,
                "https://accounts.google.com"
        ))
                .isInstanceOf(OAuth2AuthenticationException.class)
                .satisfies(ex -> assertThat(((OAuth2AuthenticationException) ex).getError().getErrorCode())
                        .isEqualTo("admin_account_linking_blocked"));
    }

    @Test
    void unverifiedGoogleEmailAndMismatchedSubAreRejected() {
        assertThatThrownBy(() -> accountService.resolveOrProvisionGoogleUser(
                "google-sub-unverified",
                "unverified@example.com",
                false,
                "Unverified",
                null,
                "https://accounts.google.com"
        ))
                .isInstanceOf(OAuth2AuthenticationException.class)
                .satisfies(ex -> assertThat(((OAuth2AuthenticationException) ex).getError().getErrorCode())
                        .isEqualTo("email_not_verified"));

        accountService.resolveOrProvisionGoogleUser(
                "google-sub-owner",
                "claimed@example.com",
                true,
                "Owner",
                null,
                "https://accounts.google.com"
        );

        assertThatThrownBy(() -> accountService.resolveOrProvisionGoogleUser(
                "google-sub-attacker",
                "claimed@example.com",
                true,
                "Attacker",
                null,
                "https://accounts.google.com"
        ))
                .isInstanceOf(OAuth2AuthenticationException.class)
                .satisfies(ex -> assertThat(((OAuth2AuthenticationException) ex).getError().getErrorCode())
                        .isEqualTo("account_linking_conflict"));
    }
}
