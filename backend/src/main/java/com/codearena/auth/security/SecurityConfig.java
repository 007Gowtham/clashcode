package com.codearena.auth.security;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final RestAuthenticationEntryPoint restAuthenticationEntryPoint;

    @Value("${cors.allowed-origins:http://localhost:3000}")
    private String allowedOrigins;

    /** Internal metrics port (not published outside Docker); -1 when actuator shares the main port. */
    @Value("${management.server.port:-1}")
    private int managementPort;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        // CSRF protection is disabled because authentication uses SameSite=Lax cookies with stateless JWTs for MVP
        http.csrf(AbstractHttpConfigurer::disable);

        // Enable CORS with custom configuration for frontend Next.js app
        http.cors(cors -> cors.configurationSource(corsConfigurationSource()));

        // Stateless session management (no server-side HTTP session storage)
        http.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));

        // Security headers: no framing, no MIME sniffing, strict referrer, HSTS when served over HTTPS
        http.headers(headers -> headers
                .frameOptions(frame -> frame.deny())
                .contentTypeOptions(c -> { })
                .referrerPolicy(r -> r.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .httpStrictTransportSecurity(h -> h.includeSubDomains(true).maxAgeInSeconds(31536000)));

        // Return consistent 401 JSON for unauthenticated requests
        http.exceptionHandling(exceptions -> exceptions.authenticationEntryPoint(restAuthenticationEntryPoint));

        // Public and protected endpoint access rules
        http.authorizeHttpRequests(authorize -> authorize
                // Prometheus scrapes the internal management port; that port is never exposed publicly
                .requestMatchers(request -> managementPort > 0 && request.getLocalPort() == managementPort).permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login", "/api/auth/logout",
                        "/api/auth/verify-email", "/api/auth/resend-verification",
                        "/api/auth/forgot-password", "/api/auth/reset-password").permitAll()
                // Only health/info are public; metrics and the rest of actuator need an admin
                .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info", "/livez", "/readyz").permitAll()
                .requestMatchers("/actuator", "/actuator/**").hasRole("ADMIN")
                .requestMatchers("/ws", "/ws/**").permitAll()
                .requestMatchers("/error").permitAll()
                // Tenora calls these service-to-service; the controller checks X-Tenora-Secret
                .requestMatchers("/internal/tenora/**").permitAll()
                .requestMatchers("/admin/**").hasRole("ADMIN")
                .anyRequest().authenticated()
        );

        // Execute JWT cookie filter before standard username/password filter
        http.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        List<String> origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        configuration.setAllowedOrigins(origins);
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setExposedHeaders(List.of("Set-Cookie"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
