# SolarScope Google OAuth 2.0 & OpenID Connect Setup Guide

This guide describes how to configure real Google Sign-In for SolarScope using Spring Security OAuth2 Client, OpenID Connect (OIDC), and SolarScope's JWT authentication pipeline.

---

## 1. Google Cloud Console Configuration

1. Open [Google Cloud Console — Credentials](https://console.cloud.google.com/apis/credentials).
2. Select your project (or create a new project) and configure the **OAuth consent screen**:
   - User Type: **External** (or **Internal** for Google Workspace orgs)
   - App name: `SolarScope`
   - Scopes: `openid`, `email`, `profile`
   - Add test users if the app is still in *Testing* publishing status.
3. Click **Create Credentials → OAuth client ID** → Application type: **Web application**.
4. Configure **Authorized JavaScript origins**:
   - Local development:
     - `http://localhost:5173`
     - `http://localhost:5174`
     - `http://localhost:8081`
   - Production:
     - `https://your-frontend-domain.com`
     - `https://your-backend-domain.com`
5. Configure **Authorized redirect URIs**:
   - Local development:
     - `http://localhost:8081/login/oauth2/code/google`
   - Production:
     - `https://your-backend-domain.com/login/oauth2/code/google`
6. Copy the generated **Client ID** and **Client Secret**.

---

## 2. Environment Variables (Never Commit Secrets)

Configure credentials strictly through environment variables (or a git-ignored `.env.local` / secret manager):

| Variable | Required | Description | Example |
| --- | --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth 2.0 Web Client ID | `1234567890-abc.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth 2.0 Client Secret (backend only) | `GOCSPX-...` |
| `GOOGLE_REDIRECT_URI` | Optional | Defaults to `{baseUrl}/login/oauth2/code/{registrationId}` | `http://localhost:8081/login/oauth2/code/google` |
| `FRONTEND_URL` | Optional | Default frontend origin for OAuth callback redirect | `http://localhost:5173` |
| `OAUTH2_ALLOWED_REDIRECT_URIS` | Optional | Comma-separated allowlist of trusted frontend origins | `http://localhost:5173,http://localhost:5174` |
| `OAUTH2_LINK_VERIFIED_LOCAL_USERS` | Optional | Controls linking verified-email Google login to existing `ROLE_USER` local accounts (`true` by default; `ROLE_ADMIN` is always blocked) | `true` |
| `OAUTH2_COOKIE_SECRET` | Optional | Dedicated HMAC-SHA256 secret for signing short-lived OAuth state cookies | Random 32+ char secret |
| `CORS_ALLOWED_ORIGINS` | Optional | Comma-separated allowed CORS origins | `http://localhost:5173,http://localhost:5174` |

### Local PowerShell Run Example

```powershell
$env:GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
$env:GOOGLE_CLIENT_SECRET="your-client-secret"
$env:FRONTEND_URL="http://localhost:5174"
mvn -f backend/pom.xml spring-boot:run
```

If running the Vite dev server locally against your local Spring Boot backend, ensure `VITE_API_BASE_URL` in `.env.local` points to `http://localhost:8081` (or is left empty to use Vite's `/api` proxy).

---

## 3. Authentication & Security Architecture

1. **Authorization Code Flow + PKCE + OIDC**:
   - Clicking **Continue with Google** checks `/api/auth/oauth2/status` and redirects to `/api/auth/oauth2/google`, which validates `redirect_uri` against `OAUTH2_ALLOWED_REDIRECT_URIS` and forwards to `/api/auth/oauth2/authorization/google`.
   - Spring Security generates a cryptographic `state`, OIDC `nonce`, and S256 PKCE `code_challenge`, storing the request in an **HMAC-SHA256 signed, `HttpOnly`, `SameSite=Lax`** cookie (`SOLARSCOPE_OAUTH2_AUTH_REQ`).
2. **Backend Token & Identity Validation**:
   - Google redirects to `/login/oauth2/code/google`.
   - Spring Security verifies the signed cookie & `state`, exchanges the authorization `code` + `code_verifier` + `GOOGLE_CLIENT_SECRET` directly with Google, and verifies the Google OIDC ID token signature (`https://www.googleapis.com/oauth2/v3/certs`), `iss`, `aud`, `exp`, and `nonce`.
   - `OAuthUserAccountService` requires `email_verified = true`, a non-blank Google `sub`, and a trusted Google issuer.
3. **Account Provisioning & Role Safety**:
   - New Google users are always created with `ROLE_USER` and `auth_provider = "GOOGLE"` (never `ROLE_ADMIN`) and an unguessable 48-byte random BCrypt password hash (preventing password login).
   - Existing `ROLE_ADMIN` accounts cannot be silently linked via external Google OAuth (`oauth_linking_blocked`).
   - Standard `ROLE_USER` accounts are matched by `google_sub` or (when enabled and `email_verified = true`) safely linked as `LOCAL_GOOGLE` without duplicates.
4. **One-Time OAuth Code Exchange**:
   - No JWT or Google access token is placed in redirect URLs or `localStorage`.
   - `OAuth2AuthenticationSuccessHandler` redirects to `/auth/oauth/callback?code=<60s-single-use-opaque-code>`.
   - React exchanges `code` via `POST /api/auth/oauth2/exchange` for a SolarScope Bearer JWT stored in `sessionStorage` (`solarscope.session`) by default.
