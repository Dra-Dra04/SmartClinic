using SmartClinic.API.Media;
using SmartClinic.Application.Patients;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using SmartClinic.Application.Abstractions;
using SmartClinic.Application.Auth;
using SmartClinic.Domain.Constants;
using SmartClinic.Infrastructure.Data;
using SmartClinic.Infrastructure.Repositories;
using SmartClinic.Infrastructure.Security;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();
builder.Services.AddScoped<IPasswordService, PasswordService>();
builder.Services.AddScoped<ITokenService, JwtTokenService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IPatientProfileService, PatientProfileService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<ArticleMediaStorage>();
builder.Services.AddSingleton<IAvatarStorage, AvatarStorage>();

var jwt = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwt.SigningKey) || Encoding.UTF8.GetByteCount(jwt.SigningKey) < 32 ||
    string.IsNullOrWhiteSpace(jwt.Issuer) || string.IsNullOrWhiteSpace(jwt.Audience) ||
    jwt.AccessTokenMinutes is < 1 or > 60)
    throw new InvalidOperationException(
        "JWT configuration is invalid. " +
        $"Environment={builder.Environment.EnvironmentName}; " +
        $"Application={builder.Environment.ApplicationName}; " +
        $"ContentRoot={builder.Environment.ContentRootPath}; " +
        $"SigningKeyBytes={Encoding.UTF8.GetByteCount(jwt.SigningKey ?? string.Empty)}; " +
        $"IssuerPresent={!string.IsNullOrWhiteSpace(jwt.Issuer)}; " +
        $"AudiencePresent={!string.IsNullOrWhiteSpace(jwt.Audience)}; " +
        $"AccessTokenMinutes={jwt.AccessTokenMinutes}. " +
        "Use Development with this API project's User Secrets, or configure Jwt via environment variables. See AUTH_GUIDE.md.");
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.IncludeErrorDetails = false;
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            if (!Guid.TryParse(context.Principal?.FindFirst("sub")?.Value, out var userId))
            {
                context.Fail("Invalid account.");
                return;
            }

            var db = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
            var sid = context.Principal?.FindFirst("sid")?.Value;
            if (sid != null)
            {
                var now = DateTime.UtcNow;
                if (!Guid.TryParse(sid, out var id) || !await db.RefreshTokens.AnyAsync(s => s.Id == id &&
                    s.UserId == userId && s.IdleUntilUtc > now && s.ExpiresAt > now, context.HttpContext.RequestAborted))
                {
                    context.Fail("Session expired.");
                    return;
                }
            }
            var account = await db.Users.AsNoTracking().Where(u => u.Id == userId)
                .Select(u => new { u.IsActive, u.Role, u.SessionVersion })
                .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
            if (account is null || !account.IsActive ||
                account.Role != context.Principal?.FindFirst("role")?.Value ||
                account.SessionVersion?.ToString() != context.Principal?.FindFirst("session_version")?.Value)
                context.Fail("Account or session is no longer active.");
        }
    };
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwt.Issuer,
        ValidateAudience = true,
        ValidAudience = jwt.Audience,
        ValidateLifetime = true,
        RequireExpirationTime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SigningKey)),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        NameClaimType = "sub",
        RoleClaimType = "role",
        ClockSkew = TimeSpan.FromSeconds(30)
    };
});
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AdminOnly", policy => policy.RequireAuthenticatedUser().RequireRole(UserRole.Admin));
    options.AddPolicy("DoctorOnly", policy => policy.RequireAuthenticatedUser().RequireRole(UserRole.Doctor));
    options.AddPolicy("PatientOnly", policy => policy.RequireAuthenticatedUser().RequireRole(UserRole.Patient));
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        }));
});
builder.Services.AddProblemDetails();
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Paste the accessToken returned by login."
    });
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme
        {
            Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
        }] = Array.Empty<string>()
    });
});
builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
        policy.WithOrigins("http://localhost:3000")
              .AllowAnyHeader()
              .AllowAnyMethod().AllowCredentials());
});
var app = builder.Build();
app.UseExceptionHandler();
if (app.Environment.IsDevelopment())
{

}
// Android emulators use the local HTTP endpoint because the desktop development certificate is not trusted on the device.
app.UseWhen(context => !(app.Environment.IsDevelopment() &&
    (context.Connection.LocalPort == 5296 || app.Configuration.GetValue<bool>("MobileDevelopment:AllowHttp"))),
    pipeline => pipeline.UseHttpsRedirection());
app.UseRouting();
app.UseCors("Frontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.Run();
