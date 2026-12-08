package com.mpc.auth.web;

import com.mpc.auth.security.oauth2.HttpCookieOAuth2AuthorizationRequestRepository;
import com.mpc.auth.service.AuthService;
import com.mpc.auth.web.dto.LoginRequest;
import com.mpc.auth.web.dto.LoginResponse;
import com.mpc.auth.web.dto.RegisterRequest;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final HttpCookieOAuth2AuthorizationRequestRepository cookieRepository;

    public AuthController(AuthService authService,
                          HttpCookieOAuth2AuthorizationRequestRepository cookieRepository) {
        this.authService = authService;
        this.cookieRepository = cookieRepository;
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, String>> register(@Valid @RequestBody RegisterRequest request) {
        authService.register(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("message", "User registered successfully"));
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        cookieRepository.clearOAuthCookies(request, response);
        return ResponseEntity.noContent().build();
    }
}
