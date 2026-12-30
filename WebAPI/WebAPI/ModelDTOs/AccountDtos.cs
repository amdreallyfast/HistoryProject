using System.ComponentModel.DataAnnotations;

namespace WebAPI.ModelDTOs
{
    public record SetupRequest(
        [Required] string SetupCode,
        [Required, EmailAddress, MaxLength(256)] string Email,
        [Required, MaxLength(256)] string Password,
        [Required, MaxLength(64)] string DisplayName);

    // The 2FA code or recovery code is left out at first; the reply says if one is needed.
    public record LoginRequest(
        [Required, MaxLength(256)] string Email,
        [Required, MaxLength(256)] string Password,
        [MaxLength(50)] string? TwoFactorCode = null,
        [MaxLength(50)] string? RecoveryCode = null);

    public record RefreshRequest([Required] string RefreshToken);

    public record EnableTwoFactorRequest([Required, MaxLength(50)] string Code);

    public record ChangePasswordRequest(
        [Required, MaxLength(256)] string CurrentPassword,
        [Required, MaxLength(256)] string NewPassword);

    // One of the two codes is needed.
    public record ResetTwoFactorRequest(
        [Required, MaxLength(256)] string Password,
        [MaxLength(50)] string? TwoFactorCode = null,
        [MaxLength(50)] string? RecoveryCode = null);

    // Not needed for the first codes after turning on 2FA. Otherwise like ResetTwoFactorRequest.
    public record NewRecoveryCodesRequest(
        [MaxLength(256)] string? Password = null,
        [MaxLength(50)] string? TwoFactorCode = null,
        [MaxLength(50)] string? RecoveryCode = null);

    // Error is a fixed word the frontend can act on; Message is for people.
    public record AccountError(string Error, string Message);

    // CanEdit is false until 2FA is on. RecoveryCodesLeft is null if none were made yet. Warning is for the admin, about the server's settings.
    public record AccountInfo(
        string Email, string DisplayName, bool IsAdmin, bool CanEdit, bool TwoFactorEnabled, int? RecoveryCodesLeft,
        string? Warning);

    // SharedKey is for typing in by hand, AuthenticatorUri for the QR code.
    public record TwoFactorSetupInfo(string SharedKey, string AuthenticatorUri);

    public record RecoveryCodes(IReadOnlyList<string> Codes);
}
