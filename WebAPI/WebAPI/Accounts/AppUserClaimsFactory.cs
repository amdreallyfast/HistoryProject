using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Records in the token whether the account has 2FA on. Turning 2FA on or off changes the security
// stamp, so older refresh tokens stop working and the claim can be out of date for at most one
// access token lifetime.
internal class AppUserClaimsFactory(
    UserManager<AppUser> users,
    RoleManager<IdentityRole<Guid>> roles,
    IOptions<IdentityOptions> options)
    : UserClaimsPrincipalFactory<AppUser, IdentityRole<Guid>>(users, roles, options)
{
    public const string TwoFactorClaim = "two_factor_enabled";

    protected override async Task<ClaimsIdentity> GenerateClaimsAsync(AppUser user)
    {
        var identity = await base.GenerateClaimsAsync(user);
        if (user.TwoFactorEnabled)
        {
            identity.AddClaim(new Claim(TwoFactorClaim, "true"));
        }
        return identity;
    }
}
