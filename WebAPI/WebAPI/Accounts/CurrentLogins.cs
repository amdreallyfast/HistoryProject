using Microsoft.AspNetCore.Identity;
using WebAPI.Models;

namespace WebAPI.Accounts;

// An access token by itself is good until it runs out. This also checks it against the account's
// security stamp, which changes with the password, with 2FA and with "Sign out other devices".
// A login from before such a change counts as not signed in, for every endpoint.
internal static class CurrentLogins
{
    // Goes between UseAuthentication and UseAuthorization.
    public static IApplicationBuilder UseCurrentLoginsOnly(this IApplicationBuilder app)
        => app.Use(async (context, next) =>
        {
            if (context.User.Identity?.IsAuthenticated == true)
            {
                var signIn = context.RequestServices.GetRequiredService<SignInManager<AppUser>>();
                if (await signIn.ValidateSecurityStampAsync(context.User) is null)
                {
                    context.User = new();
                }
            }
            await next(context);
        });
}
