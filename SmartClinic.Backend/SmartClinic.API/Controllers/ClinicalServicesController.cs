using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using SmartClinic.Domain.Entities;
using SmartClinic.Infrastructure.Data;

namespace SmartClinic.API.Controllers;

[ApiController, Route("api/admin/clinical-services"), Authorize(Policy = "AdminOnly")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ClinicalServicesController(ApplicationDbContext db) : ControllerBase
{
    private static readonly Dictionary<string, string> Types = new()
    {
        ["Consultation"] = "Khám bệnh", ["Laboratory"] = "Xét nghiệm", ["Ultrasound"] = "Siêu âm",
        ["Endoscopy"] = "Nội soi", ["Imaging"] = "Chẩn đoán hình ảnh", ["Pathology"] = "Giải phẫu bệnh"
    };

    public record Input([Required, RegularExpression(@"[a-zA-Z0-9._-]{1,50}")] string Code,
        [Required, StringLength(300)] string Name, [Required] string ServiceType, int DepartmentId,
        [Required] decimal? Price, [Required] bool? RequiresPayment, [Required] bool? IsActive);
    public record PriceInput([Required] decimal? Price, [Required] bool? RequiresPayment);
    public record StatusInput([Required] bool? IsActive);

    private IQueryable<ClinicalService> Published => db.ClinicalServices.Where(s => s.IsActive && s.Department.IsActive);

    private static IQueryable<object> Project(IQueryable<ClinicalService> query) =>
        query.OrderBy(s => s.Name).ThenBy(s => s.Id).Select(s => new {
            s.Id, s.Code, s.Name, s.ServiceType, s.Price, s.RequiresPayment, s.DepartmentId,
            DepartmentName = s.Department.Name, s.IsActive, s.CreatedAtUtc
        });

    [AllowAnonymous, HttpGet("/api/clinical-services/types")]
    public IActionResult Categories() => Ok(Types);

    [AllowAnonymous, HttpGet("/api/clinical-services")]
    public async Task<IActionResult> PublicList(CancellationToken ct) => Ok(await Project(Published).ToListAsync(ct));

    [AllowAnonymous, HttpGet("/api/clinical-services/{id:int}")]
    public async Task<IActionResult> Detail(int id, CancellationToken ct)
    {
        var item = await Project(Published.Where(s => s.Id == id)).FirstOrDefaultAsync(ct);
        return item == null ? NotFound() : Ok(item);
    }

    [HttpGet("suggest-code")]
    public async Task<IActionResult> SuggestCode(string serviceType, CancellationToken ct)
    {
        var prefix = serviceType switch {
            "Consultation" => "KB", "Laboratory" => "XN", "Ultrasound" => "SA",
            "Imaging" => "HA", "Endoscopy" => "NS", "Pathology" => "GPB", _ => null
        };
        if (prefix == null) return BadRequest();
        var codes = await db.ClinicalServices.Where(s => s.Code.StartsWith(prefix)).Select(s => s.Code).ToListAsync(ct);
        var used = codes.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var number = 1;
        while (used.Contains(prefix + number.ToString("D3"))) number++;
        return Ok(new { code = prefix + number.ToString("D3") });
    }

    [HttpGet("summary")]
    public async Task<IActionResult> Summary(CancellationToken ct) => Ok(await db.ClinicalServices
        .GroupBy(s => s.ServiceType).Select(g => new { ServiceType = g.Key, Total = g.Count(), Active = g.Count(s => s.IsActive) })
        .ToListAsync(ct));

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct, string? search = null, string? serviceType = null,
        int? departmentId = null, bool? isActive = null, [Range(1, 1000000)] int page = 1, [Range(1, 100)] int pageSize = 10)
    {
        var query = db.ClinicalServices.AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(s => s.Code.Contains(term) || s.Name.Contains(term));
        }
        if (departmentId.HasValue) query = query.Where(s => s.DepartmentId == departmentId);
        if (isActive.HasValue) query = query.Where(s => s.IsActive == isActive);
        if (!string.IsNullOrEmpty(serviceType)) query = query.Where(s => s.ServiceType == serviceType);
        var total = await query.CountAsync(ct);
        var items = await Project(query).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Ok(new { total, items });
    }

    private static bool ValidPrice(decimal? price, bool? paid) =>
        price is >= 0 and <= 9999999999999999m && decimal.Round(price.Value, 2) == price
        && (paid == true ? price > 0 : price == 0);

    [HttpPost]
    public Task<IActionResult> Create(Input input, CancellationToken ct) => Save(null, input, ct);

    [HttpPut("{id:int}")]
    public Task<IActionResult> Update(int id, Input input, CancellationToken ct) => Save(id, input, ct);

    private async Task<IActionResult> Save(int? id, Input input, CancellationToken ct)
    {
        if (!Types.ContainsKey(input.ServiceType) || (input.ServiceType != "Consultation" && input.Name.Trim().Length > 200))
            return BadRequest(new { message = "Kiểm tra nhóm dịch vụ và tên cận lâm sàng." });
        if (!ValidPrice(input.Price, input.RequiresPayment))
            return BadRequest(new { message = "Dịch vụ thu phí cần giá dương, dịch vụ miễn phí có giá 0." });
        if (!await db.Departments.AnyAsync(d => d.Id == input.DepartmentId && d.IsActive, ct))
            return BadRequest(new { message = "Chọn khoa đang hoạt động." });
        var row = id == null ? new ClinicalService() : await db.ClinicalServices.FindAsync([id.Value], ct);
        if (row == null) return NotFound();
        if (!id.HasValue) db.ClinicalServices.Add(row);
        row.Code = input.Code.ToUpperInvariant();
        row.Name = input.Name.Trim();
        row.DepartmentId = input.DepartmentId;
        row.ServiceType = input.ServiceType;
        row.Price = input.Price;
        row.RequiresPayment = input.RequiresPayment == true;
        row.IsActive = input.IsActive == true;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            return Conflict(new { message = "Mã dịch vụ đã tồn tại. Hãy chọn mã khác." });
        }
        return Ok(new { row.Id });
    }

    [HttpPatch("{id:int}/price")]
    public async Task<IActionResult> Price(int id, PriceInput input, CancellationToken ct)
    {
        if (!ValidPrice(input.Price, input.RequiresPayment))
            return BadRequest(new { message = "Đơn giá không hợp lệ." });
        var row = await db.ClinicalServices.FindAsync([id], ct);
        if (row == null) return NotFound();
        row.Price = input.Price;
        row.RequiresPayment = input.RequiresPayment == true;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> Status(int id, StatusInput input, CancellationToken ct)
    {
        var row = await db.ClinicalServices.FindAsync([id], ct);
        if (row == null) return NotFound();
        if (input.IsActive == true && !await db.Departments.AnyAsync(d => d.Id == row.DepartmentId && d.IsActive, ct))
            return Conflict(new { message = "Khoa thực hiện đã ngừng hoạt động." });
        row.IsActive = input.IsActive == true;
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
