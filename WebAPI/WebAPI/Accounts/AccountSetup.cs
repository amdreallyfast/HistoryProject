using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.Identity;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Registers accounts and login (claudePlans/15).
//
// Logins are bearer tokens rather than a cookie because the site (azurestaticapps.net) and the
// API (azurewebsites.net) are unrelated sites to a browser, and Safari and Firefox restrict
// cookies between unrelated sites by default.
internal static class AccountSetup
{
    public const string AdminRole = "Admin";

    // Staying signed in: every refresh issues a new refresh token with a full lifetime, so this
    // is a limit on inactivity, not on the total length of a login.
    public static readonly TimeSpan InactivityLimit = TimeSpan.FromDays(10);
    public static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromHours(1);

    public static IServiceCollection AddAccounts(this IServiceCollection services)
    {
        // Tokens are encrypted with these keys. In the database they survive redeployments;
        // losing them would sign everyone out.
        services.AddDataProtection()
            .SetApplicationName("HistoryProject")
            .PersistKeysToDbContext<HistoryProjectDbContext>();

        // Encrypted with a key that is not in the database. See SecretCipher.
        services.AddSingleton<SecretCipher>();
        services.AddOptions<KeyManagementOptions>().Configure<SecretCipher>((options, cipher) =>
        {
            if (cipher.IsOn) options.XmlEncryptor = new KeyRingEncryptor(cipher);
        });

        services.AddAuthentication(IdentityConstants.BearerScheme)
            .AddBearerToken(IdentityConstants.BearerScheme, options =>
            {
                options.BearerTokenExpiration = AccessTokenLifetime;
                options.RefreshTokenExpiration = InactivityLimit;
            });
        services.AddAuthorization();

        services.AddIdentityCore<AppUser>(options =>
            {
                options.User.RequireUniqueEmail = true;

                // Length over composition rules: long passphrases are stronger and easier.
                options.Password.RequiredLength = 12;
                options.Password.RequireDigit = false;
                options.Password.RequireLowercase = false;
                options.Password.RequireUppercase = false;
                options.Password.RequireNonAlphanumeric = false;

                // Wrong passwords and wrong 2FA codes both count.
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
            })
            .AddRoles<IdentityRole<Guid>>()
            .AddEntityFrameworkStores<HistoryProjectDbContext>()
            .AddUserStore<EncryptingUserStore>()
            .AddSignInManager()
            .AddClaimsPrincipalFactory<AppUserClaimsFactory>()
            .AddDefaultTokenProviders();

        services.AddScoped<EncryptingUserStore>();
        services.AddScoped<SecretUpgrade>();
        services.AddScoped<AccountCreator>();
        return services;
    }
}
