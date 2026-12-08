package com.mpc.auth.web.dto;

public class OAuthExchangeResponse {

    private final String token;
    private final String type;
    private final boolean remember;
    private final UserSummary user;

    public OAuthExchangeResponse(String token, String type, boolean remember, UserSummary user) {
        this.token = token;
        this.type = type;
        this.remember = remember;
        this.user = user;
    }

    public String getToken() {
        return token;
    }

    public String getType() {
        return type;
    }

    public boolean isRemember() {
        return remember;
    }

    public UserSummary getUser() {
        return user;
    }

    public static class UserSummary {
        private final String fullName;
        private final String email;
        private final String role;
        private final String authProvider;
        private final String avatarUrl;

        public UserSummary(String fullName, String email, String role, String authProvider, String avatarUrl) {
            this.fullName = fullName;
            this.email = email;
            this.role = role;
            this.authProvider = authProvider;
            this.avatarUrl = avatarUrl;
        }

        public String getFullName() {
            return fullName;
        }

        public String getEmail() {
            return email;
        }

        public String getRole() {
            return role;
        }

        public String getAuthProvider() {
            return authProvider;
        }

        public String getAvatarUrl() {
            return avatarUrl;
        }
    }
}
