using System.Net;
using System.Threading.RateLimiting;
using WebAPI.ModelDTOs;

namespace WebAPI.Accounts;

// Slows down anyone who sends many login requests. The lockout stops guessing at one account; this
// also covers the setup code and the cost of checking passwords.
internal static class RequestLimits
{
    // Policy for [EnableRateLimiting].
    public const string Login = "Login";
    public const int LoginRequestsPerMinute = 30;

    public static IServiceCollection AddRequestLimits(this IServiceCollection services)
        => services.AddRateLimiter(options =>
        {
            options.AddPolicy(Login, context => RateLimitPartition.GetFixedWindowLimiter(ClientAddress(context),
                _ => new() { PermitLimit = LoginRequestsPerMinute, Window = TimeSpan.FromMinutes(1) }));
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            // Same names as the other errors: the controllers' JSON settings don't apply here.
            options.OnRejected = async (context, cancellationToken) => await context.HttpContext.Response.WriteAsJsonAsync(
                new AccountError("TooManyRequests", "Too many requests. Try again in a minute."),
                new System.Text.Json.JsonSerializerOptions(), cancellationToken);
        });

    // In Azure every connection comes from the App Service's front end, which adds the real address
    // to the END of X-Forwarded-For. Anything before that was sent by the client and proves nothing.
    internal static string ClientAddress(HttpContext context)
    {
        var last = context.Request.Headers["X-Forwarded-For"].LastOrDefault()?.Split(',')[^1].Trim();
        if (!string.IsNullOrEmpty(last))
        {
            return IPEndPoint.TryParse(last, out var endpoint) ? endpoint.Address.ToString() : last;
        }
        return context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }
}
