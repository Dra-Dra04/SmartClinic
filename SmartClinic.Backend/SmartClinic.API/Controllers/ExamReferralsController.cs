using System.ComponentModel.DataAnnotations;
using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SmartClinic.Domain.Entities;
using SmartClinic.Infrastructure.Data;

namespace SmartClinic.API.Controllers;

[ApiController, Authorize, Route("api/clinic/referrals")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ExamReferralsController(ApplicationDbContext db) : ControllerBase
{
    private Guid Actor => Guid.TryParse(User.FindFirst("sub")?.Value, out var id) ? id : Guid.Empty;
    private IQueryable<DoctorProfile> ServiceDoctors => db.DoctorProfiles.Where(d =>
        d.Specialty.WorkspaceType == "ClinicalService" && d.User.IsActive && d.User.DeletedAtUtc == null);
    private IQueryable<Department> ReceivingDepartments => db.Departments.Where(k => k.IsActive
        && ServiceDoctors.Any(d => d.PrimaryDepartmentId == k.Id));

    [HttpGet("departments"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Departments(CancellationToken ct) => Ok(await ReceivingDepartments
        .OrderBy(k => k.Name).Select(k => new { k.Id, k.Name }).ToListAsync(ct));

    public record NewReferral(Guid Id, int DepartmentId, [Required, StringLength(200)] string Service,
        [StringLength(2000)] string? Reason);

    [HttpPost("visits/{visitId:guid}"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Create(Guid visitId, NewReferral input, CancellationToken ct)
    {
        if (input.Id == Guid.Empty) return BadRequest();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var visit = await db.Appointments.FromSqlInterpolated(
            $"SELECT * FROM dbo.Appointments WITH (UPDLOCK,HOLDLOCK) WHERE Id={visitId}")
            .Where(a => a.TimeSlot.DoctorId == Actor && a.TimeSlot.Doctor.Specialty.WorkspaceType == "Consultation")
            .FirstOrDefaultAsync(ct);
        if (visit is null) return NotFound();
        var existing = await db.ExamReferrals.FindAsync([input.Id], ct);
        if (existing != null) return existing.AppointmentId == visitId && existing.Service == input.Service.Trim()
            && existing.DepartmentId == input.DepartmentId && existing.Reason == input.Reason?.Trim() ? NoContent() : Conflict();
        if (visit.Status != "CheckedIn") return Conflict(new { message = "Lượt khám không còn mở." });
        if (!await ReceivingDepartments.AnyAsync(k => k.Id == input.DepartmentId, ct))
            return BadRequest(new { message = "Khoa chưa có bác sĩ cận lâm sàng đang hoạt động." });
        var last = await db.ExamReferrals.Where(r => r.AppointmentId == visitId).MaxAsync(r => (int?)r.Sequence, ct);
        db.ExamReferrals.Add(new ExamReferral { Id = input.Id, AppointmentId = visitId, DepartmentId = input.DepartmentId,
            Sequence = (last ?? 0) + 1, Service = input.Service.Trim(), Reason = input.Reason?.Trim() });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpGet("visits/{visitId:guid}"), Authorize(Roles = "Patient,Doctor")]
    public async Task<IActionResult> Journey(Guid visitId, CancellationToken ct)
    {
        var patient = User.IsInRole("Patient");
        var visit = await db.Appointments.Where(a => a.Id == visitId &&
            (patient ? a.PatientId == Actor : a.TimeSlot.DoctorId == Actor))
            .Select(a => new { a.Status, Department = db.Departments.Where(k => k.Id == a.TimeSlot.Doctor.PrimaryDepartmentId)
                .Select(k => k.Name).FirstOrDefault(), Room = db.DoctorSchedules.Where(s => s.Id == a.TimeSlot.ScheduleId)
                .Select(s => s.Room).FirstOrDefault() }).FirstOrDefaultAsync(ct);
        if (visit is null) return NotFound();
        var steps = await db.ExamReferrals.Where(r => r.AppointmentId == visitId).OrderBy(r => r.Sequence)
            .Select(r => new { r.Id, r.Service, Department = r.Department.Name, r.Status, r.Room, r.AssigneeName,
                Result = patient ? null : r.Result }).ToListAsync(ct);
        var next = steps.FirstOrDefault(r => r.Status == "Pending" || r.Status == "Accepted");
        string? instruction = null;
        if (steps.Count > 0 && visit.Status != "Completed")
            instruction = next == null ? $"Mời quay lại {visit.Department} · phòng {visit.Room} để chờ kết luận."
                : next.Room == null ? $"Chờ {next.Department} nhận phiếu {next.Service}."
                : $"Mời đến {next.Department} · phòng {next.Room} để thực hiện {next.Service}. Bác sĩ tiếp nhận: {next.AssigneeName}.";
        return Ok(new { instruction, steps });
    }

    [HttpGet("inbox"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Inbox(CancellationToken ct)
    {
        var myDepartment = ServiceDoctors.Where(d => d.UserId == Actor).Select(d => d.PrimaryDepartmentId);
        return Ok(await db.ExamReferrals.Where(r => (r.Status == "Pending" && myDepartment.Contains(r.DepartmentId))
                || (r.AssigneeId == Actor && r.Status != "Reported"))
            .OrderBy(r => r.Appointment.TimeSlot.StartTime).ThenBy(r => r.Sequence)
            .Select(r => new { r.Id, r.Service, r.Reason, r.Status, r.Room, Patient = r.Appointment.Patient.FullName,
                Department = r.Department.Name, r.Sequence }).ToListAsync(ct));
    }

    [HttpPut("{id:guid}/accept"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Accept(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var shift = await (from s in db.DoctorSchedules join d in ServiceDoctors on s.DoctorId equals d.UserId
            where d.UserId == Actor && s.IsActive && s.StartTime <= now && s.EndTime > now
            select new { s.Room, d.PrimaryDepartmentId, d.User.FullName }).FirstOrDefaultAsync(ct);
        if (shift == null) return Conflict(new { message = "Bạn cần có ca trực đang diễn ra để nhận phiếu." });
        var changed = await db.ExamReferrals.Where(r => r.Id == id && r.Status == "Pending" && r.DepartmentId == shift.PrimaryDepartmentId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "Accepted").SetProperty(r => r.AssigneeId, Actor)
                .SetProperty(r => r.Room, shift.Room).SetProperty(r => r.AssigneeName, shift.FullName), ct);
        if (changed == 0) return Conflict(new { message = "Phiếu không còn chờ nhận tại khoa của bạn." });
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/perform"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Perform(Guid id, CancellationToken ct)
    {
        var changed = await db.ExamReferrals.Where(r => r.Id == id && r.AssigneeId == Actor && r.Status == "Accepted"
            && !db.ExamReferrals.Any(p => p.AppointmentId == r.AppointmentId && p.Sequence < r.Sequence
                && (p.Status == "Pending" || p.Status == "Accepted")))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "Performed"), ct);
        return changed == 1 ? NoContent() : Conflict(new { message = "Kiểm tra lại phiếu và thứ tự thực hiện của bệnh nhân." });
    }

    public record Findings([Required, StringLength(4000)] string Result);
    [HttpPut("{id:guid}/report"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Report(Guid id, Findings input, CancellationToken ct)
    {
        var changed = await db.ExamReferrals.Where(r => r.Id == id && r.AssigneeId == Actor && r.Status == "Performed")
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "Reported").SetProperty(r => r.Result, input.Result.Trim()), ct);
        return changed == 1 ? NoContent() : Conflict(new { message = "Chỉ trả kết quả sau khi hoàn thành thực hiện." });
    }
}
