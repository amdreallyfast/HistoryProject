using Azure.Core.Cryptography;
using Azure.Identity;
using Azure.Security.KeyVault.Keys.Cryptography;
using Microsoft.AspNetCore.Authorization;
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
    // The nightly live tests' account. Exists only on the test site.
    public const string LiveTestRole = "LiveTest";

    // Policies for [Authorize].
    public const string CanEdit = "CanEdit";
    public const string CanDelete = "CanDelete";

    // Staying signed in: every refresh issues a new refresh token with a full lifetime, so this
    // is a limit on inactivity, not on the total length of a login.
    public static readonly TimeSpan InactivityLimit = TimeSpan.FromDays(10);
    public static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromHours(1);

    public static IServiceCollection AddAccounts(this IServiceCollection services, IHostEnvironment environment, IConfiguration config)
    {
        // Tokens are encrypted with these keys. In the database they survive redeployments;
        // losing them would sign everyone out and lose the 2FA keys.
        var dataProtection = services.AddDataProtection()
            .SetApplicationName("HistoryProject")
            .PersistKeysToDbContext<HistoryProjectDbContext>();

        // Locked with a key that is not in the database. See LoginSecrets.
        services.AddSingleton<SecretCipher>();
        services.AddSingleton<LoginSecrets>();
        if (config[LoginSecrets.VaultKeySetting] is { Length: > 0 } vaultKey)
        {
            // No password: Azure gives the App Service its identity.
            dataProtection.ProtectKeysWithAzureKeyVault(vaultKey, _ => new VaultKeyResolver(
                new KeyResolver(new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned))));
        }
        else
        {
            services.AddOptions<KeyManagementOptions>().Configure<SecretCipher>((options, cipher) =>
            {
                if (cipher.IsOn) options.XmlEncryptor = new KeyRingEncryptor(cipher);
            });
        }

        services.AddAuthentication(IdentityConstants.BearerScheme)
            .AddBearerToken(IdentityConstants.BearerScheme, options =>
            {
                options.BearerTokenExpiration = AccessTokenLifetime;
                options.RefreshTokenExpiration = InactivityLimit;
            });
        // Editing needs 2FA. The exceptions can't exist in production: the local development
        // account, and the live tests' account, which has nobody to read a code.
        services.AddAuthorization(options =>
        {
            bool IsLiveTest(AuthorizationHandlerContext context)
                => environment.IsTesting() && context.User.IsInRole(LiveTestRole);

            options.AddPolicy(CanEdit, policy => policy
                .RequireAuthenticatedUser()
                .RequireAssertion(context =>
                    context.User.HasClaim(AppUserClaimsFactory.TwoFactorClaim, "true")
                    || environment.IsDevelopment()
                    || IsLiveTest(context)));
            options.AddPolicy(CanDelete, policy => policy
                .Combine(options.GetPolicy(CanEdit)!)
                .RequireAssertion(context => context.User.IsInRole(AdminRole) || IsLiveTest(context)));
        });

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

        services.AddScoped<SecretUpgrade>();
        services.AddScoped<LoginAttempts>();
        services.AddScoped<AccountCreator>();
        return services;
    }
}
