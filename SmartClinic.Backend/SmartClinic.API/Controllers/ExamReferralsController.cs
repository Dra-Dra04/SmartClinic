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

    public record NewReferral(Guid Id, int DepartmentId, int ServiceId, [Required, StringLength(200)] string Service,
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
        if (visit.Status != "InProgress" && visit.Status != "Resumed") return Conflict(new { message = "Lượt khám không còn mở." });
        if (!await ReceivingDepartments.AnyAsync(k => k.Id == input.DepartmentId, ct))
            return BadRequest(new { message = "Khoa chưa có bác sĩ cận lâm sàng đang hoạt động." });
        var service = await db.ClinicalServices.AsNoTracking().SingleOrDefaultAsync(s => s.Id == input.ServiceId
            && s.DepartmentId == input.DepartmentId && s.IsActive && s.Department.IsActive && s.ServiceType != "Consultation", ct);
        if (service == null || service.Name != input.Service.Trim() || service.Name.Length > 200)
            return Conflict(new { message = "Dịch vụ đã thay đổi hoặc ngừng cung cấp. Vui lòng tải lại danh mục." });
        var last = await db.ExamReferrals.Where(r => r.AppointmentId == visitId).MaxAsync(r => (int?)r.Sequence, ct);
        db.ExamReferrals.Add(new ExamReferral { Id = input.Id, AppointmentId = visitId, DepartmentId = input.DepartmentId,
            Sequence = (last ?? 0) + 1, Service = service.Name, Reason = input.Reason?.Trim() });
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
                Files = r.Files.Where(f => !patient && r.Status == "Reported").Select(f => new { f.Id, f.Name, f.ContentType, f.Size }).ToList(),
                Result = patient ? null : r.Result }).ToListAsync(ct);
        var next = steps.FirstOrDefault(r => r.Status == "Pending" || r.Status == "Accepted");
        var reported = steps.Count(s => s.Status == "Reported");
        var room = string.IsNullOrWhiteSpace(visit.Room) ? "phòng khám ban đầu" : $"phòng {visit.Room}";
        var destination = $"{visit.Department} · {room}";
        var (stage, instruction) = visit.Status switch
        {
            "CheckedIn" => ("Chờ khám", $"Vui lòng chờ trước {destination} và vào khi được gọi."),
            "InProgress" or "Resumed" => (visit.Status == "Resumed" ? "Đang khám lại" : "Đang khám",
                $"Mời vào {destination}. Chờ bác sĩ hướng dẫn trước khi di chuyển."),
            "AwaitingCLS" when next?.Status == "Pending" => ("Chờ khoa nhận phiếu",
                $"Chờ {next.Department} tiếp nhận phiếu {next.Service}. Chưa di chuyển cho đến khi có số phòng."),
            "AwaitingCLS" when next != null => ("Đến phòng cận lâm sàng",
                $"Mời đến {next.Department} · phòng {next.Room} để thực hiện {next.Service}. Bác sĩ tiếp nhận: {next.AssigneeName}."),
            "AwaitingCLS" when reported < steps.Count => ("Chờ kết quả",
                $"Đã thực hiện các chỉ định. Vui lòng chờ trước {destination} trong khi khoa trả kết quả."),
            "AwaitingCLS" => ("Đã đủ kết quả", $"Mời quay lại {destination} và báo với nhân viên phòng khám để được tiếp tục khám."),
            "WaitingReturn" => ("Chờ khám lại", $"Đã xác nhận bạn quay lại. Vui lòng chờ trước {destination} đến khi được gọi."),
            "Completed" => ("Đã hoàn tất", "Lượt khám đã hoàn tất."),
            _ => ("Chờ tiếp nhận", "Vui lòng liên hệ quầy tiếp nhận khi đến phòng khám.")
        };
        return Ok(new { visit.Status, stage, instruction, reported, steps,
            nextId = visit.Status == "AwaitingCLS" ? next?.Id : null });
    }

    [HttpGet("inbox"), Authorize(Roles = "Doctor")]
    public async Task<IActionResult> Inbox(CancellationToken ct, [FromQuery] DateOnly? reportedDate = null)
    {
        var myDepartment = ServiceDoctors.Where(d => d.UserId == Actor).Select(d => d.PrimaryDepartmentId);
        var day = (reportedDate ?? DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7))).ToDateTime(TimeOnly.MinValue).AddHours(-7);
        var query = reportedDate.HasValue
            ? db.ExamReferrals.Where(r => r.AssigneeId == Actor && r.Status == "Reported"
                && r.Appointment.TimeSlot.StartTime >= day && r.Appointment.TimeSlot.StartTime < day.AddDays(1))
            : db.ExamReferrals.Where(r => (r.Appointment.Status == "AwaitingCLS" && r.Status == "Pending" && myDepartment.Contains(r.DepartmentId))
                || (r.AssigneeId == Actor && r.Status != "Reported"));
        return Ok(await query
            .OrderBy(r => r.Appointment.TimeSlot.StartTime).ThenBy(r => r.Sequence)
            .Select(r => new { r.Id, r.Service, r.Reason, r.Status, r.Room, Patient = r.Appointment.Patient.FullName,
                Department = r.Department.Name, r.Sequence, r.Appointment.TimeSlot.StartTime,
                r.Appointment.Patient.Dob, r.Appointment.Patient.Gender, Doctor = r.Appointment.TimeSlot.Doctor.User.FullName,
                Blocked = db.ExamReferrals.Any(p => p.AppointmentId == r.AppointmentId && p.Sequence < r.Sequence
                    && (p.Status == "Pending" || p.Status == "Accepted")),
                r.Result, Files = r.Files.Select(f => new { f.Id, f.Name, f.ContentType, f.Size }).ToList()
            }).ToListAsync(ct));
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
        var changed = await db.ExamReferrals.Where(r => r.Id == id && r.Appointment.Status == "AwaitingCLS" && r.Status == "Pending" && r.DepartmentId == shift.PrimaryDepartmentId)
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
    public Task<IActionResult> Report(Guid id, Findings input, CancellationToken ct) =>
        Publish(id, input.Result.Trim(), [], ct);

    [HttpPost("{id:guid}/report"), Authorize(Roles = "Doctor")]
    [Consumes("multipart/form-data"), RequestSizeLimit(22 * 1024 * 1024)]
    public async Task<IActionResult> UploadReport(Guid id, [FromForm] ReferralReport input, CancellationToken ct)
    {
        if (!await db.ExamReferrals.AnyAsync(r => r.Id == id && r.AssigneeId == Actor && r.Status == "Performed", ct))
            return Conflict(new { message = "Phiếu chưa thực hiện hoặc không thuộc bác sĩ này." });
        var result = input.Summary();
        if (result.Length > 4000 || (result.Length == 0 && input.Files.Count == 0))
            return BadRequest(new { message = "Nhập kết quả hoặc đính kèm tệp. Nội dung tối đa 4.000 ký tự." });
        if (input.Files.Count > 5 || input.Files.Sum(f => f.Length) > 20 * 1024 * 1024)
            return BadRequest(new { message = "Tối đa 5 tệp, tổng dung lượng 20 MB." });
        var files = new List<ExamReferralFile>();
        foreach (var upload in input.Files)
        {
            var file = await ReferralReport.ReadFile(upload, id, ct);
            if (file == null) return BadRequest(new { message = "Tệp không hợp lệ. Chọn ảnh JPG/PNG, PDF, DOC hoặc DOCX tối đa 10 MB mỗi tệp." });
            files.Add(file);
        }
        return await Publish(id, result.Length > 0 ? result : "Xem kết quả trong tệp đính kèm.", files, ct);
    }

    private async Task<IActionResult> Publish(Guid id, string result, List<ExamReferralFile> files, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var changed = await db.ExamReferrals.Where(r => r.Id == id && r.AssigneeId == Actor && r.Status == "Performed")
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "Reported").SetProperty(r => r.Result, result), ct);
        if (changed == 0) return Conflict(new { message = "Phiếu đã trả kết quả hoặc chưa thực hiện." });
        db.AddRange(files);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [HttpGet("files/{id:guid}"), Authorize(Roles = "Doctor,Patient")]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct, Guid? visitId = null)
    {
        var actor = Actor;
        if (actor == Guid.Empty) return Unauthorized();
        var patient = User.IsInRole("Patient");
        var file = await db.Set<ExamReferralFile>().AsNoTracking()
            .Where(f => f.Id == id && f.Referral.Status == "Reported" &&
                (patient ? f.Referral.Appointment.PatientId == actor && f.Referral.Appointment.Status == "Completed"
                 : f.Referral.AssigneeId == actor || f.Referral.Appointment.TimeSlot.DoctorId == actor ||
                 (visitId.HasValue && db.Appointments.Any(a => a.Id == visitId && a.TimeSlot.DoctorId == actor
                    && a.PatientId == f.Referral.Appointment.PatientId && f.Referral.Appointment.Status == "Completed"
                    && a.TimeSlot.StartTime > f.Referral.Appointment.TimeSlot.StartTime
                    && a.TimeSlot.Doctor.Specialty.WorkspaceType == "Consultation"
                    && (a.Status == "CheckedIn" || a.Status == "InProgress" || a.Status == "Resumed"
                        || a.Status == "WaitingReturn" || a.Status == "AwaitingCLS" || a.Status == "Completed")))))
            .SingleOrDefaultAsync(ct);
        if (file == null) return NotFound();
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(file.Content, file.ContentType, file.Name);
    }
}
