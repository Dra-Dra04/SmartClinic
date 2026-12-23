using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using SmartClinic.Application.Abstractions;
using SmartClinic.Domain.Entities;
using SmartClinic.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using SmartClinic.Application.Auth;
namespace SmartClinic.API.Controllers;
[ApiController]
[Route("api/auth")]
public sealed class AuthController(IAuthService authService, ApplicationDbContext db, ITokenService tokens, TimeProvider clock) : ControllerBase
{
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken ct)
    {
        var result = await authService.RegisterAsync(request, ct);
        return result.IsSuccess ? StatusCode(201, result.Value) : Failure(result.Error!.Value, result.Message);
    }

    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var result = await authService.LoginAsync(request, ct, id);
        if (!result.IsSuccess) return Failure(result.Error!.Value, result.Message);
        var login = result.Value!;
        var version = new JwtSecurityTokenHandler().ReadJwtToken(login.AccessToken).Claims
            .FirstOrDefault(c => c.Type == "session_version")?.Value;
        var now = clock.GetUtcNow().UtcDateTime;
        var secret = NewSecret();
        var session = new RefreshToken
        {
            Id = id, UserId = login.UserId, Token = Hash(secret), ExpiresAt = now.AddHours(8),
            IdleUntilUtc = now.AddMinutes(15), Role = login.Role,
            AccountVersion = Guid.TryParse(version, out var v) ? v : null
        };
        await db.RefreshTokens.Where(s => s.UserId == login.UserId && s.ExpiresAt <= now).ExecuteDeleteAsync(ct);
        db.RefreshTokens.Add(session);
        await db.SaveChangesAsync(ct);
        return SessionResponse(login, session, secret, Request.Headers["X-Session-Client"] == "native");
    }

    public record SessionRequest(Guid SessionId, string? RefreshToken);
    private static string NewSecret() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string CookieName(Guid id) => $"sc_refresh_{id:N}";
    private IActionResult SessionResponse(LoginResponse login, RefreshToken session, string secret, bool native)
    {
        Response.Headers.CacheControl = "no-store";
        if (!native) Response.Cookies.Append(CookieName(session.Id), secret, new CookieOptions {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.None, Path = "/api/auth",
            Expires = DateTime.SpecifyKind(session.ExpiresAt, DateTimeKind.Utc)
        });
        return Ok(new { login.UserId, login.Email, login.Role, login.DoctorWorkspace, login.FullName, login.HasPhoto, login.AccessToken,
            login.AccessTokenExpiresAtUtc, sessionId = session.Id, refreshToken = native ? secret : null,
            idleUntilUtc = DateTime.SpecifyKind(session.IdleUntilUtc!.Value, DateTimeKind.Utc),
            expiresAtUtc = DateTime.SpecifyKind(session.ExpiresAt, DateTimeKind.Utc) });
    }

    private string? Credential(SessionRequest input) => Request.Headers["X-Session-Client"].ToString() switch
    {
        "web" => Request.Cookies[CookieName(input.SessionId)],
        "native" => input.RefreshToken,
        _ => null
    };

    [AllowAnonymous, HttpPost("refresh")]
    public async Task<IActionResult> Refresh(SessionRequest input, CancellationToken ct)
    {
        var secret = Credential(input);
        if (secret?.Length != 64) return Unauthorized();
        var hash = Hash(secret);
        var now = clock.GetUtcNow().UtcDateTime;
        var session = await db.RefreshTokens.AsNoTracking().Include(s => s.User).SingleOrDefaultAsync(
            s => s.Id == input.SessionId && s.Token == hash && s.IdleUntilUtc > now && s.ExpiresAt > now, ct);
        if (session == null || !session.User.IsActive || session.User.DeletedAtUtc != null ||
            session.Role != session.User.Role || session.AccountVersion != session.User.SessionVersion) return Unauthorized();
        var next = NewSecret();
        var changed = await db.RefreshTokens.Where(s => s.Id == session.Id && s.Token == hash)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.Token, Hash(next)), ct);
        if (changed == 0) return Unauthorized();
        var access = tokens.CreateAccessToken(session.User, session.Id);
        return SessionResponse(new(session.UserId, session.User.Email, session.User.Role, access.Value, access.ExpiresAtUtc),
            session, next, Request.Headers["X-Session-Client"] == "native");
    }

    [Authorize, HttpPost("activity")]
    public async Task<IActionResult> Activity(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sid")?.Value, out var id)) return Unauthorized();
        var now = clock.GetUtcNow().UtcDateTime;
        var until = now.AddMinutes(15);
        var changed = await db.RefreshTokens.Where(s => s.Id == id && s.IdleUntilUtc > now && s.ExpiresAt > now)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.IdleUntilUtc, until), ct);
        return changed == 1 ? Ok(new { idleUntilUtc = until }) : Unauthorized();
    }

    [AllowAnonymous, HttpPost("logout")]
    public async Task<IActionResult> Logout(SessionRequest input, CancellationToken ct)
    {
        var secret = Credential(input);
        if (secret?.Length == 64)
        {
            var hash = Hash(secret);
            await db.RefreshTokens.Where(s => s.Id == input.SessionId && s.Token == hash).ExecuteDeleteAsync(ct);
            Response.Cookies.Delete(CookieName(input.SessionId), new CookieOptions { Path = "/api/auth", Secure = true, SameSite = SameSiteMode.None });
        }
        return NoContent();
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var userId)) return Unauthorized();
        var result = await authService.GetCurrentUserAsync(userId, ct);
        return result.IsSuccess ? Ok(result.Value) : Failure(result.Error!.Value, result.Message);
    }

    private ObjectResult Failure(AuthError error, string? message)
    {
        var status = error switch { AuthError.Validation => 400, AuthError.EmailAlreadyExists => 409, _ => 401 };
        var problem = new ProblemDetails { Status = status, Title = message };
        problem.Extensions["code"] = error.ToString();
        return new ObjectResult(problem) { StatusCode = status };
    }
}
