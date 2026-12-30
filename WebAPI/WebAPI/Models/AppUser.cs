using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;

namespace WebAPI.Models
{
    // A login account (claudePlans/15). Identity supplies the email, password hash, lockout and
    // 2FA fields. Never return this from an endpoint: it holds the password hash.
    public class AppUser : IdentityUser<Guid>
    {
        // The public name shown as a revision's author.
        [MaxLength(64)] // as Event.RevisionAuthor
        public string DisplayName { get; set; } = string.Empty;
    }
}
