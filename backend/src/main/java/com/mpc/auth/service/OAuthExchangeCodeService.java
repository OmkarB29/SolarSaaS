package com.mpc.auth.service;

import com.mpc.auth.web.dto.OAuthExchangeResponse;
import com.mpc.user.domain.User;
import com.mpc.user.repository.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class OAuthExchangeCodeService {

    private static final Duration CODE_TTL = Duration.ofSeconds(60);
    private static final int MAX_PENDING_CODES = 5000;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final Map<String, PendingExchange> pendingCodes = new ConcurrentHashMap<>();
    private final UserRepository userRepository;
    private final JwtService jwtService;

    public OAuthExchangeCodeService(UserRepository userRepository, JwtService jwtService) {
        this.userRepository = userRepository;
        this.jwtService = jwtService;
    }

    public String createCode(User user, boolean remember) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("Authenticated user is required to issue exchange code");
        }
        evictExpired();
        if (pendingCodes.size() >= MAX_PENDING_CODES) {
            pendingCodes.clear();
        }
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        pendingCodes.put(code, new PendingExchange(user.getId(), remember, Instant.now().plus(CODE_TTL)));
        return code;
    }

    @Transactional(readOnly = true)
    public OAuthExchangeResponse consumeCode(String code) {
        if (code == null || code.isBlank()) {
            throw new BadCredentialsException("Google authentication session expired or invalid. Please sign in again.");
        }
        PendingExchange exchange = pendingCodes.remove(code.trim());
        if (exchange == null || Instant.now().isAfter(exchange.expiresAt())) {
            throw new BadCredentialsException("Google authentication session expired or invalid. Please sign in again.");
        }

        User user = userRepository.findById(exchange.userId())
                .orElseThrow(() -> new BadCredentialsException("Authenticated user account no longer exists."));

        String jwt = jwtService.generateToken(user);
        OAuthExchangeResponse.UserSummary summary = new OAuthExchangeResponse.UserSummary(
                user.getUsername(),
                user.getEmail(),
                user.getRole(),
                user.getAuthProvider(),
                user.getAvatarUrl()
        );
        return new OAuthExchangeResponse(jwt, "Bearer", exchange.remember(), summary);
    }

    private void evictExpired() {
        Instant now = Instant.now();
        pendingCodes.entrySet().removeIf(entry -> now.isAfter(entry.getValue().expiresAt()));
    }

    private record PendingExchange(Long userId, boolean remember, Instant expiresAt) {
    }
}
