package com.codearena.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Request bodies for email verification, password reset and password change. */
public final class AccountRequests {

    private AccountRequests() {
    }

    public record EmailRequest(
            @NotBlank(message = "Email is required") @Email(message = "Invalid email format") @Size(max = 255) String email) {
    }

    public record VerifyEmailRequest(
            @NotBlank(message = "Email is required") @Email(message = "Invalid email format") @Size(max = 255) String email,
            @NotBlank(message = "Code is required") @Pattern(regexp = "^\\d{6}$", message = "The code has 6 digits") String code) {
    }

    public record ResetPasswordRequest(
            @NotBlank(message = "Email is required") @Email(message = "Invalid email format") @Size(max = 255) String email,
            @NotBlank(message = "Code is required") @Pattern(regexp = "^\\d{6}$", message = "The code has 6 digits") String code,
            @NotBlank(message = "New password is required") @Size(min = 8, max = 72, message = "Password must be 8–72 characters") String newPassword,
            @NotBlank(message = "Confirm password is required") String confirmPassword) {
    }

    public record ChangePasswordRequest(
            @NotBlank(message = "Current password is required") @Size(max = 72) String currentPassword,
            @NotBlank(message = "New password is required") @Size(min = 8, max = 72, message = "Password must be 8–72 characters") String newPassword,
            @NotBlank(message = "Confirm password is required") String confirmPassword) {
    }
}
