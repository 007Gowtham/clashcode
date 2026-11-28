package com.codearena.auth;

import com.codearena.auth.dto.LoginRequest;
import com.codearena.auth.dto.RegisterRequest;
import com.codearena.auth.repository.UserRepository;
import com.codearena.auth.service.MailService;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.mock.mockito.MockBean;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class AuthIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private MailService mailService;

    /** The last verification code "emailed" to this address. */
    private String lastVerifyCode(String email) {
        ArgumentCaptor<String> code = ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(mailService, org.mockito.Mockito.atLeastOnce())
                .sendVerificationCode(org.mockito.ArgumentMatchers.eq(email), org.mockito.ArgumentMatchers.anyString(), code.capture());
        return code.getValue();
    }

    private String lastResetCode(String email) {
        ArgumentCaptor<String> code = ArgumentCaptor.forClass(String.class);
        org.mockito.Mockito.verify(mailService, org.mockito.Mockito.atLeastOnce())
                .sendPasswordResetCode(org.mockito.ArgumentMatchers.eq(email), org.mockito.ArgumentMatchers.anyString(), code.capture());
        return code.getValue();
    }

    private String json(Object o) throws Exception {
        return objectMapper.writeValueAsString(o);
    }

    /** Registers and verifies an account, returning the session cookie. */
    private Cookie registerVerified(String username, String email, String password) throws Exception {
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json(RegisterRequest.builder().username(username).email(email)
                                .password(password).confirmPassword(password).build())))
                .andExpect(status().isCreated());
        MvcResult r = mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", email, "code", lastVerifyCode(email)))))
                .andExpect(status().isOk())
                .andReturn();
        return r.getResponse().getCookie("access_token");
    }

    @BeforeEach
    void setUp() {
        userRepository.deleteAll();
    }

    @Test
    @DisplayName("Integration: Register then login sets cookie, and /api/auth/me works with cookie")
    void testRegisterLoginAndAccessProtectedMeEndpoint() throws Exception {
        // 1. Register a new user
        RegisterRequest registerRequest = RegisterRequest.builder()
                .username("competitive_coder")
                .email("Coder@CodeArena.com")
                .password("superSecret123")
                .confirmPassword("superSecret123")
                .build();

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNotEmpty())
                .andExpect(jsonPath("$.username").value("competitive_coder"))
                .andExpect(jsonPath("$.email").value("coder@codearena.com"))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.passwordHash").doesNotExist());

        // 2. Login before verifying is refused with EMAIL_NOT_VERIFIED
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(LoginRequest.builder().identifier("competitive_coder").password("superSecret123").build())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("EMAIL_NOT_VERIFIED"))
                .andExpect(jsonPath("$.email").value("coder@codearena.com"))
                .andExpect(cookie().doesNotExist("access_token"));

        // 3. Verify with the emailed code (signs in), then login works too
        mockMvc.perform(post("/api/auth/verify-email")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "coder@codearena.com", "code", lastVerifyCode("coder@codearena.com")))))
                .andExpect(status().isOk())
                .andExpect(cookie().exists("access_token"))
                .andExpect(jsonPath("$.emailVerified").value(true));

        LoginRequest loginRequest = LoginRequest.builder()
                .identifier("competitive_coder")
                .password("superSecret123")
                .build();

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(loginRequest)))
                .andExpect(status().isOk())
                .andExpect(cookie().exists("access_token"))
                .andExpect(cookie().httpOnly("access_token", true))
                .andExpect(cookie().path("access_token", "/"))
                .andExpect(jsonPath("$.username").value("competitive_coder"))
                .andExpect(jsonPath("$.email").value("coder@codearena.com"))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andReturn();

        Cookie authCookie = loginResult.getResponse().getCookie("access_token");
        assertThat(authCookie).isNotNull();
        assertThat(authCookie.getValue()).isNotEmpty();

        // 3. /api/auth/me with valid cookie returns 200 and user details
        mockMvc.perform(get("/api/auth/me")
                        .cookie(authCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("competitive_coder"))
                .andExpect(jsonPath("$.email").value("coder@codearena.com"))
                .andExpect(jsonPath("$.id").isNotEmpty());

        // 4. Logout clears the cookie
        mockMvc.perform(post("/api/auth/logout")
                        .cookie(authCookie))
                .andExpect(status().isOk())
                .andExpect(cookie().maxAge("access_token", 0))
                .andExpect(jsonPath("$.message").value("Logged out successfully"));
    }

    @Test
    @DisplayName("Integration: /api/auth/me returns 401 JSON when accessed without cookie")
    void testMeWithoutCookieReturns401() throws Exception {
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Unauthorized"))
                .andExpect(jsonPath("$.message").value("Full authentication is required to access this resource"))
                .andExpect(jsonPath("$.timestamp").isNotEmpty());
    }

    @Test
    @DisplayName("Integration: Register duplicate username returns 409 Conflict")
    void testRegisterDuplicateUsernameReturns409() throws Exception {
        RegisterRequest user1 = RegisterRequest.builder()
                .username("john_doe")
                .email("john@codearena.com")
                .password("Clash2Win88")
                .confirmPassword("Clash2Win88")
                .build();

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(user1)))
                .andExpect(status().isCreated());

        RegisterRequest duplicateUsername = RegisterRequest.builder()
                .username("john_doe")
                .email("different_email@codearena.com")
                .password("Clash2Win88")
                .confirmPassword("Clash2Win88")
                .build();

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicateUsername)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.message").value("Username is already taken"));
    }

    @Test
    @DisplayName("Integration: Register invalid request returns 400 with per-field messages")
    void testRegisterValidationFailureReturns400() throws Exception {
        RegisterRequest invalidRequest = RegisterRequest.builder()
                .username("a") // too short
                .email("not-an-email") // invalid email
                .password("short") // too short (< 8)
                .confirmPassword("short")
                .build();

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.errors.username").isNotEmpty())
                .andExpect(jsonPath("$.errors.email").isNotEmpty())
                .andExpect(jsonPath("$.errors.password").isNotEmpty());
    }

    @Test
    @DisplayName("Integration: Malformed JSON returns 400 Bad Request")
    void testMalformedJsonReturns400() throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"test\", confirmPassword: \"missing_quotes\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("Malformed or unreadable JSON request body"));
    }

    @Test
    @DisplayName("Integration: Actuator health is public, prometheus needs auth")
    void testActuatorEndpoints() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));

        // Metrics are not public
        mockMvc.perform(get("/actuator/prometheus"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Integration: wrong verification code counts down tries; resend for unknown email answers generically")
    void testWrongCodeAndGenericResend() throws Exception {
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json(RegisterRequest.builder().username("typo_tim").email("tim@codearena.com")
                                .password("Clash2Win88").confirmPassword("Clash2Win88").build())))
                .andExpect(status().isCreated());
        String good = lastVerifyCode("tim@codearena.com");
        String wrong = good.equals("000000") ? "111111" : "000000";

        mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "tim@codearena.com", "code", wrong))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_CODE"))
                .andExpect(jsonPath("$.message").value(containsString("4 tries left")));

        mockMvc.perform(post("/api/auth/resend-verification").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "nobody@codearena.com"))))
                .andExpect(status().isOk());
        // Second request within a minute is rate limited, whether or not the account exists
        mockMvc.perform(post("/api/auth/resend-verification").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "nobody@codearena.com"))))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    }

    @Test
    @DisplayName("Integration: forgot + reset password signs out old sessions; new password works")
    void testForgotAndResetPassword() throws Exception {
        Cookie oldSession = registerVerified("reset_rita", "rita@codearena.com", "Clash2Win88");
        mockMvc.perform(get("/api/auth/me").cookie(oldSession)).andExpect(status().isOk());

        mockMvc.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "rita@codearena.com"))))
                .andExpect(status().isOk());
        String code = lastResetCode("rita@codearena.com");

        mockMvc.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "rita@codearena.com", "code", code,
                                "newPassword", "Fresh4Start77", "confirmPassword", "Fresh4Start77"))))
                .andExpect(status().isOk());

        // Code is single-use
        mockMvc.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("email", "rita@codearena.com", "code", code,
                                "newPassword", "Another5Go88", "confirmPassword", "Another5Go88"))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/auth/me").cookie(oldSession)).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json(LoginRequest.builder().identifier("reset_rita").password("Clash2Win88").build())))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json(LoginRequest.builder().identifier("RESET_RITA").password("Fresh4Start77").build())))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Integration: change password checks the current one and keeps only this session")
    void testChangePassword() throws Exception {
        Cookie first = registerVerified("change_carl", "carl@codearena.com", "Clash2Win88");
        MvcResult second = mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json(LoginRequest.builder().identifier("change_carl").password("Clash2Win88").build())))
                .andExpect(status().isOk()).andReturn();
        Cookie otherDevice = second.getResponse().getCookie("access_token");

        mockMvc.perform(post("/api/auth/change-password").cookie(first).contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("currentPassword", "wrongOne11",
                                "newPassword", "Brand9New99", "confirmPassword", "Brand9New99"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PASSWORD_RULE"));

        MvcResult changed = mockMvc.perform(post("/api/auth/change-password").cookie(first).contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("currentPassword", "Clash2Win88",
                                "newPassword", "Brand9New99", "confirmPassword", "Brand9New99"))))
                .andExpect(status().isOk())
                .andExpect(cookie().exists("access_token"))
                .andReturn();
        Cookie fresh = changed.getResponse().getCookie("access_token");

        mockMvc.perform(get("/api/auth/me").cookie(fresh)).andExpect(status().isOk());
        mockMvc.perform(get("/api/auth/me").cookie(otherDevice)).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/change-password").contentType(MediaType.APPLICATION_JSON)
                        .content(json(java.util.Map.of("currentPassword", "x", "newPassword", "Brand9New99", "confirmPassword", "Brand9New99"))))
                .andExpect(status().isUnauthorized());
    }
}
