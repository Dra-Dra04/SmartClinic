using System;
using System.Collections.Generic;

namespace SmartClinic.Domain.Entities;

public partial class RefreshToken
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public string Token { get; set; } = null!;

    public DateTime ExpiresAt { get; set; }

    public DateTime? IdleUntilUtc { get; set; }
    public Guid? AccountVersion { get; set; }
    public string? Role { get; set; }

    public virtual User User { get; set; } = null!;
}
