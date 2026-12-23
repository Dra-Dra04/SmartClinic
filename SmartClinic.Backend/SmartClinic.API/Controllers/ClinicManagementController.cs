using System.ComponentModel.DataAnnotations;
using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SmartClinic.Domain.Entities;
using SmartClinic.Infrastructure.Data;

namespace SmartClinic.API.Controllers;

[ApiController, Route("api/clinic"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ClinicManagementController(ApplicationDbContext db) : ControllerBase
{
    [Authorize(Policy = "AdminOnly"), HttpGet("admin/service-usage")]
    public async Task<IActionResult> ServiceUsage(CancellationToken ct)
    {
        var counts = await db.ExamReferrals.AsNoTracking()
            .Where(r => r.Status == "Performed" || r.Status == "Reported")
            .GroupBy(r => new { r.DepartmentId, Department = r.Department.Name, Service = r.Service.Trim() })
            .Select(g => new {
                g.Key.DepartmentId, g.Key.Department, g.Key.Service,
                Total = g.Count(), Reported = g.Count(r => r.Status == "Reported")
            })
            .OrderByDescending(x => x.Total).ToListAsync(ct);
        return Ok(counts);
    }

    [HttpGet("departments")]
    public async Task<IActionResult> Departments(CancellationToken ct) => Ok(await db.Departments.AsNoTracking()
        .Where(x => x.IsActive || User.IsInRole("Admin")).OrderBy(x => x.Name).ToListAsync(ct));

    public record DepartmentInput([Required, StringLength(50)] string Code, [Required, StringLength(200)] string Name, bool IsActive);

    [Authorize(Policy = "AdminOnly"), HttpPost("departments")]
    public async Task<IActionResult> SaveDepartment(DepartmentInput input, CancellationToken ct) => await DepartmentSave(null,input,ct);
    [Authorize(Policy = "AdminOnly"), HttpPut("departments/{id:int}")]
    public async Task<IActionResult> UpdateDepartment(int id, DepartmentInput input, CancellationToken ct) => await DepartmentSave(id,input,ct);
    private async Task<IActionResult> DepartmentSave(int? id, DepartmentInput input, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(input.Code) || string.IsNullOrWhiteSpace(input.Name)) return BadRequest(new {message="Nhập mã và tên khoa."});
        if (await db.Departments.AnyAsync(x=>x.Id!=id && x.Code==input.Code.Trim(),ct)) return Conflict(new {message="Mã khoa đã tồn tại."});
        var row=id.HasValue ? await db.Departments.FindAsync([id.Value],ct) : new Department();
        if(row==null) return NotFound();
        row.Code=input.Code.Trim(); row.Name=input.Name.Trim(); row.IsActive=input.IsActive;
        if(!id.HasValue) db.Departments.Add(row);
        await db.SaveChangesAsync(ct); return Ok(row);
    }

    private IQueryable<DoctorProfile> PublicDoctors() => db.DoctorProfiles.AsNoTracking().Where(d=>d.User.Role=="Doctor" && d.User.IsActive && d.User.DeletedAtUtc==null && d.IsPublished && db.Departments.Any(k=>k.Id==d.PrimaryDepartmentId && k.IsActive));

    [HttpGet("doctors")]
    public async Task<IActionResult> Doctors([FromQuery] int? departmentId, [FromQuery, StringLength(150)] string? search,
        [FromQuery] bool featured=false, CancellationToken ct=default)
    {
        var q=PublicDoctors();
        if(departmentId.HasValue) q=q.Where(d=>d.PrimaryDepartmentId==departmentId);
        if(!string.IsNullOrWhiteSpace(search)) q=q.Where(d=>d.User.FullName!=null && d.User.FullName.Contains(search.Trim()));
        if(featured) q=q.Where(d=>d.IsFeatured);
        return Ok(await ProjectDoctors(q.OrderBy(d=>d.SortOrder).ThenBy(d=>d.User.FullName)).ToListAsync(ct));
    }
    [Authorize(Policy="AdminOnly"), HttpGet("admin/doctors")]
    public async Task<IActionResult> AdminDoctors(CancellationToken ct) => Ok(await ProjectDoctors(db.DoctorProfiles.AsNoTracking().Where(d=>d.User.Role=="Doctor" && d.User.DeletedAtUtc==null).OrderBy(d=>d.User.FullName)).ToListAsync(ct));

    private IQueryable<DoctorView> ProjectDoctors(IQueryable<DoctorProfile> q) => q.Select(d=>new DoctorView(d.UserId,d.User.FullName ?? d.User.Email,d.SpecialtyId,d.PrimaryDepartmentId,
        db.Departments.Where(k=>k.Id==d.PrimaryDepartmentId).Select(k=>k.Name).FirstOrDefault(),d.Title,d.Position,d.Bio,d.Expertise,d.Education,d.WorkHistory,d.Certificates,d.ConsultationFee ?? 0,d.IsPublished,d.IsFeatured,d.AcceptingBookings,d.SortOrder,d.Photo!=null));
    public record DoctorView(Guid Id,string FullName,int SpecialtyId,int? DepartmentId,string? DepartmentName,string? Title,string? Position,string? Bio,string? Expertise,string? Education,string? WorkHistory,string? Certificates,decimal ConsultationFee,bool IsPublished,bool IsFeatured,bool AcceptingBookings,int SortOrder,bool HasPhoto);
    public record DoctorInput([Required,StringLength(100)] string FullName,int DepartmentId,[StringLength(150)] string? Title,[StringLength(255)] string? Position,
        [StringLength(10000)] string? Bio,[StringLength(10000)] string? Expertise,[StringLength(10000)] string? Education,[StringLength(10000)] string? WorkHistory,[StringLength(10000)] string? Certificates,
        [Range(0,100000000)] decimal ConsultationFee,bool IsPublished,bool IsFeatured,bool AcceptingBookings,[Range(0,10000)] int SortOrder);

    [HttpGet("doctors/{id:guid}")]
    public async Task<IActionResult> Doctor(Guid id,CancellationToken ct) { var row=await ProjectDoctors(PublicDoctors().Where(d=>d.UserId==id)).FirstOrDefaultAsync(ct); return row==null?NotFound():Ok(row); }

    [Authorize(Policy="AdminOnly"),HttpPut("admin/doctors/{id:guid}")]
    public async Task<IActionResult> SaveDoctor(Guid id,DoctorInput input,CancellationToken ct)
    {
        if(string.IsNullOrWhiteSpace(input.FullName)) return BadRequest(new{message="Nhập họ tên bác sĩ."});
        var doctor=await db.DoctorProfiles.Include(d=>d.User).FirstOrDefaultAsync(d=>d.UserId==id && d.User.Role=="Doctor" && d.User.DeletedAtUtc==null,ct);
        if(doctor==null) return NotFound();
        if(!await db.Departments.AnyAsync(k=>k.Id==input.DepartmentId && k.IsActive,ct)) return BadRequest(new{message="Chọn khoa đang hoạt động."});
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        doctor.User.FullName=input.FullName.Trim(); doctor.PrimaryDepartmentId=input.DepartmentId;
        doctor.Title=input.Title; doctor.Position=input.Position; doctor.Bio=input.Bio; doctor.Expertise=input.Expertise;
        doctor.Education=input.Education;doctor.WorkHistory=input.WorkHistory;doctor.Certificates=input.Certificates;
        doctor.ConsultationFee=input.ConsultationFee;doctor.IsPublished=input.IsPublished;doctor.IsFeatured=input.IsFeatured;
        doctor.AcceptingBookings=input.AcceptingBookings;doctor.SortOrder=input.SortOrder;
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.DoctorDepartments SET IsPrimary=0, IsActive=0 WHERE DoctorId={id} AND DepartmentId<>{input.DepartmentId}",ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE dbo.DoctorDepartments SET IsPrimary=1, IsActive=1 WHERE DoctorId={id} AND DepartmentId={input.DepartmentId}; IF @@ROWCOUNT=0 INSERT INTO dbo.DoctorDepartments(DoctorId,DepartmentId,IsPrimary,IsActive,AssignedAtUtc) VALUES ({id},{input.DepartmentId},1,1,SYSUTCDATETIME());",ct);
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); return NoContent();
    }

    [Authorize(Policy="AdminOnly"),HttpPost("admin/doctors/{id:guid}/photo"),RequestSizeLimit(5300000)]
    public async Task<IActionResult> PhotoUpload(Guid id,IFormFile file,CancellationToken ct)
    {
        var doctor=await db.DoctorProfiles.FirstOrDefaultAsync(d=>d.UserId==id && d.User.Role=="Doctor" && d.User.DeletedAtUtc==null,ct);
        if(doctor==null)return NotFound();
        if(file.Length is <=0 or >5242880) return BadRequest(new{message="Ảnh tối đa 5 MB."});
        using var stream=new MemoryStream(); await file.CopyToAsync(stream,ct); var bytes=stream.ToArray();
        var type=bytes.Length>12 && bytes[0]==255 && bytes[1]==216 && bytes[2]==255?"image/jpeg":bytes.Length>8 && bytes.AsSpan(0,8).SequenceEqual(new byte[]{137,80,78,71,13,10,26,10})?"image/png":bytes.Length>12 && System.Text.Encoding.ASCII.GetString(bytes,0,4)=="RIFF" && System.Text.Encoding.ASCII.GetString(bytes,8,4)=="WEBP"?"image/webp":null;
        if(type==null)return BadRequest(new{message="Chỉ hỗ trợ ảnh JPEG, PNG, WebP."});
        doctor.Photo=bytes;doctor.PhotoContentType=type;await db.SaveChangesAsync(ct);return NoContent();
    }
    [HttpGet("doctors/{id:guid}/photo")]
    public async Task<IActionResult> Photo(Guid id,CancellationToken ct)
    {
        var ownProfile = User.IsInRole("Doctor") && Guid.TryParse(User.FindFirst("sub")?.Value, out var actor) && actor == id;
        var q = ownProfile || User.IsInRole("Admin") ? db.DoctorProfiles.AsNoTracking() : PublicDoctors();
        var row=await q.Where(x=>x.UserId==id).Select(x=>new{x.Photo,x.PhotoContentType}).FirstOrDefaultAsync(ct);
        return row?.Photo==null?NotFound():File(row.Photo,row.PhotoContentType ?? "image/jpeg");
    }

    public record ScheduleInput(Guid DoctorId, DateTimeOffset StartTime,DateTimeOffset EndTime,[Range(5,120)] int SlotMinutes,[Required,StringLength(100)] string Room);
    [Authorize(Policy="AdminOnly"),HttpGet("admin/schedules")]
    public async Task<IActionResult> Schedules(CancellationToken ct) => Ok(await db.DoctorSchedules.AsNoTracking().OrderByDescending(x=>x.StartTime).Select(s=>new{s.Id,s.DoctorId,DepartmentId=db.DoctorProfiles.Where(d=>d.UserId==s.DoctorId).Select(d=>d.PrimaryDepartmentId).FirstOrDefault(),s.StartTime,s.EndTime,s.Room,s.SlotMinutes,s.IsActive,TotalSlots=db.TimeSlots.Count(t=>t.ScheduleId==s.Id),HasAppointments=db.Appointments.Any(a=>a.TimeSlot.ScheduleId==s.Id),DoctorName=db.DoctorProfiles.Where(d=>d.UserId==s.DoctorId).Select(d=>d.User.FullName).FirstOrDefault(),Booked=db.TimeSlots.Count(t=>t.ScheduleId==s.Id && t.Appointments.Any(a=>a.Status!="Cancelled"))}).ToListAsync(ct));

    [Authorize(Policy="AdminOnly"),HttpPost("admin/schedules")]
    public Task<IActionResult> CreateSchedule(ScheduleInput input,CancellationToken ct) => SaveSchedule(null,input,ct);

    [Authorize(Policy="AdminOnly"),HttpPut("admin/schedules/{id:guid}")]
    public Task<IActionResult> UpdateSchedule(Guid id,ScheduleInput input,CancellationToken ct) => SaveSchedule(id,input,ct);

    private async Task<IActionResult> SaveSchedule(Guid? id,ScheduleInput input,CancellationToken ct)
    {
        return await SaveSchedules(id, new[] { input }, ct);
    }

    public record WeeklyInput(Guid DoctorId, DateOnly Monday, [Range(1,12)] int Weeks,
        [Required] int[] Shifts, [Range(5,120)] int SlotMinutes, [Required,StringLength(100)] string Room);

    [Authorize(Policy="AdminOnly"),HttpPost("admin/schedules/weekly")]
    public async Task<IActionResult> CreateWeekly(WeeklyInput input, CancellationToken ct)
    {
        if (input.Monday.DayOfWeek != DayOfWeek.Monday || input.Monday.Year < 2000 || input.Monday.Year > 9998 ||
            input.Shifts.Length == 0 || input.Shifts.Any(x => x < 0 || x > 13))
            return BadRequest(new { message = "Chọn tuần bắt đầu từ thứ Hai và ít nhất một buổi khám." });
        var shifts = new List<ScheduleInput>();
        var now = DateTimeOffset.UtcNow;
        for (var week = 0; week < input.Weeks; week++)
        {
            foreach (var shift in input.Shifts.Distinct().Order())
            {
                var morning = shift % 2 == 0;
                var date = input.Monday.AddDays(week * 7 + shift / 2);
                var start = new DateTimeOffset(date.ToDateTime(new TimeOnly(morning ? 8 : 13, 30)), TimeSpan.FromHours(7));
                var end = start.AddHours(morning ? 3 : 4);
                if (end > now)
                    shifts.Add(new(input.DoctorId, start, end, input.SlotMinutes, input.Room));
            }
        }
        if (shifts.Count == 0) return BadRequest(new { message = "Không còn buổi nào chưa kết thúc trong các tuần đã chọn." });
        return await SaveSchedules(null, shifts, ct);
    }

    private async Task<IActionResult> SaveSchedules(Guid? id, IReadOnlyList<ScheduleInput> shifts, CancellationToken ct)
    {
        var first = shifts[0];
        var now = DateTime.UtcNow;
        var today = now.AddHours(7).Date.AddHours(-7);
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        var d = await LockSchedulingDoctor(first.DoctorId, ct);
        if (d == null) return BadRequest(new { message = "Bác sĩ cần thuộc khoa đang hoạt động." });
        Guid scheduleId = default;
        foreach (var input in shifts)
        {
            var start=input.StartTime.UtcDateTime;var end=input.EndTime.UtcDateTime;
            if(input.SlotMinutes is <5 or >120 || start < today || end <= now || (id.HasValue && start <= now) || end<=start || end-start>TimeSpan.FromHours(12) || (end-start).TotalMinutes%input.SlotMinutes!=0 || string.IsNullOrWhiteSpace(input.Room))return BadRequest(new{message="Ca mới phải bắt đầu từ hôm nay và chưa kết thúc, tối đa 12 giờ và chia hết theo thời lượng khám."});
            var existing = id.HasValue ? await db.DoctorSchedules.FirstOrDefaultAsync(s=>s.Id==id,ct) : null;
            if(id.HasValue && existing==null)return NotFound();
            if(existing!=null && (!existing.IsActive || existing.StartTime<=DateTime.UtcNow))return Conflict(new{message="Chỉ sửa được ca chưa bắt đầu và chưa hủy."});
            if(existing!=null && existing.DoctorId!=input.DoctorId)return BadRequest(new{message="Không thể đổi bác sĩ của ca. Hãy hủy và tạo ca mới."});
            if(id.HasValue && await db.Appointments.AnyAsync(a=>a.TimeSlot.ScheduleId==id,ct))return Conflict(new{message="Ca đã có lịch sử đặt khám, không thể sửa giờ. Hãy tạo ca mới để giữ nguyên lịch sử."});
            var conflict = await AllocationConflict(id, input.DoctorId, d.PrimaryDepartmentId, input.Room.Trim(), start, end, ct);
            if (conflict != null) return conflict;
            var schedule=existing ?? new DoctorSchedule{Id=Guid.NewGuid(),DoctorId=input.DoctorId,StartTime=start,EndTime=end,SlotMinutes=input.SlotMinutes,Room=input.Room.Trim()};
            if(existing==null)db.DoctorSchedules.Add(schedule);
            else {
                db.TimeSlots.RemoveRange(await db.TimeSlots.Where(t=>t.ScheduleId==id).ToListAsync(ct));
                schedule.StartTime=start;schedule.EndTime=end;schedule.SlotMinutes=input.SlotMinutes;schedule.Room=input.Room.Trim();
            }
            for(var t=start;t<end;t=t.AddMinutes(input.SlotMinutes))
                if (t.AddMinutes(input.SlotMinutes) > now) db.TimeSlots.Add(new TimeSlot{Id=Guid.NewGuid(),DoctorId=input.DoctorId,StartTime=t,EndTime=t.AddMinutes(input.SlotMinutes),IsBooked=false,ScheduleId=schedule.Id});
            scheduleId = schedule.Id;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { id = scheduleId, count = shifts.Count });
    }

    private async Task<DoctorProfile?> LockSchedulingDoctor(Guid doctorId, CancellationToken ct)
    {
        // Serialize room allocations across doctors as well as concurrent edits.
        await db.Database.ExecuteSqlRawAsync("DECLARE @result int; EXEC @result = sp_getapplock @Resource=N'ClinicScheduleAllocation', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @result < 0 THROW 50001, 'Schedule allocation busy', 1;",ct);
        // Serialize schedule changes and bookings for a doctor to prevent overlapping slots.
        var d=await db.DoctorProfiles.FromSqlInterpolated($"SELECT * FROM dbo.DoctorProfiles WITH (UPDLOCK,HOLDLOCK) WHERE UserId={doctorId}").Include(d=>d.User).FirstOrDefaultAsync(ct);
        if(d==null || d.User.Role!="Doctor" || !d.User.IsActive || d.User.DeletedAtUtc!=null || !await db.Departments.AnyAsync(k=>k.Id==d.PrimaryDepartmentId && k.IsActive,ct)) return null;
        return d;
    }

    private async Task<IActionResult?> AllocationConflict(Guid? id, Guid doctorId, int? departmentId, string room,
        DateTime start, DateTime end, CancellationToken ct)
    {
        if(await db.DoctorSchedules.AnyAsync(s=>s.Id!=id && (s.IsActive || db.Appointments.Any(a=>a.TimeSlot.ScheduleId==s.Id && a.Status!="Cancelled")) && s.Room==room && s.StartTime<end && s.EndTime>start
            && db.DoctorProfiles.Any(p => p.UserId == s.DoctorId && p.PrimaryDepartmentId == departmentId),ct))return Conflict(new{message="Phòng của khoa đã được sử dụng trong khoảng thời gian này."});
        if(await db.TimeSlots.AnyAsync(t=>(!id.HasValue || t.ScheduleId!=id) && t.DoctorId==doctorId && t.StartTime<end && t.EndTime>start && (t.ScheduleId==null || t.Appointments.Any(a=>a.Status!="Cancelled") || db.DoctorSchedules.Any(s=>s.Id==t.ScheduleId && s.IsActive)),ct))return Conflict(new{message="Bác sĩ đã có lịch trong khoảng thời gian này."});
        return null;
    }

    [Authorize(Policy="AdminOnly"), HttpPut("admin/schedules/{id:guid}/reopen")]
    public async Task<IActionResult> ReopenSchedule(Guid id, CancellationToken ct)
    {
        var doctorId = await db.DoctorSchedules.Where(s => s.Id == id).Select(s => (Guid?)s.DoctorId).SingleOrDefaultAsync(ct);
        if (doctorId == null) return NotFound();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var doctor = await LockSchedulingDoctor(doctorId.Value, ct);
        if (doctor == null) return BadRequest(new { message = "Bác sĩ cần thuộc khoa đang hoạt động." });
        var schedule = await db.DoctorSchedules.SingleOrDefaultAsync(s => s.Id == id, ct);
        if (schedule == null) return NotFound();
        if (schedule.StartTime <= DateTime.UtcNow) return Conflict(new { message = "Chỉ mở lại được ca chưa bắt đầu." });
        if (schedule.IsActive) return NoContent();
        var conflict = await AllocationConflict(id, doctorId.Value, doctor.PrimaryDepartmentId, schedule.Room,
            schedule.StartTime, schedule.EndTime, ct);
        if (conflict != null) return conflict;
        schedule.IsActive = true;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [Authorize(Policy="AdminOnly"),HttpGet("admin/schedules/{id:guid}/appointments")]
    public async Task<IActionResult> ScheduleAppointments(Guid id,CancellationToken ct)
    {
        if(!await db.DoctorSchedules.AnyAsync(s=>s.Id==id,ct))return NotFound();
        return Ok(await db.Appointments.AsNoTracking().Where(a=>a.TimeSlot.ScheduleId==id)
            .OrderBy(a=>a.TimeSlot.StartTime).Select(a=>new{a.Id,a.Status,a.Symptom,
                PatientName=a.Patient.FullName,PhoneNumber=a.Patient.User.PhoneNumber,
                a.TimeSlot.StartTime,a.TimeSlot.EndTime}).ToListAsync(ct));
    }

    [Authorize(Policy="AdminOnly"),HttpDelete("admin/schedules/{id:guid}")]
    public async Task<IActionResult> RemoveSchedule(Guid id,CancellationToken ct, [FromQuery] bool closeBookings = false)
    {
        var doctorId=await db.DoctorSchedules.AsNoTracking().Where(s=>s.Id==id).Select(s=>(Guid?)s.DoctorId).FirstOrDefaultAsync(ct);
        if(doctorId==null)return NotFound();
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        await db.DoctorProfiles.FromSqlInterpolated($"SELECT * FROM dbo.DoctorProfiles WITH (UPDLOCK,HOLDLOCK) WHERE UserId={doctorId.Value}").LoadAsync(ct);
        var schedule=await db.DoctorSchedules.FirstOrDefaultAsync(s=>s.Id==id,ct);if(schedule==null)return NotFound();
        if(schedule.StartTime<=DateTime.UtcNow)return Conflict(new{message="Không thể hủy ca đã bắt đầu."});
        if(!closeBookings && await db.Appointments.AnyAsync(a=>a.TimeSlot.ScheduleId==id && a.Status!="Cancelled",ct))return Conflict(new{message="Ca đã có lịch hẹn, không thể hủy ca."});
        schedule.IsActive=false;await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);return NoContent();
    }

    private IQueryable<TimeSlot> OpenSlots(Guid id) =>
        db.TimeSlots.AsNoTracking().Where(t => t.DoctorId == id && t.StartTime > DateTime.UtcNow && t.IsBooked != true &&
            db.DoctorSchedules.Any(s => s.Id == t.ScheduleId && s.IsActive) && !t.Appointments.Any(a => a.Status != "Cancelled"));

    [HttpGet("doctors/{id:guid}/available-dates")]
    public async Task<IActionResult> AvailableDates(Guid id, CancellationToken ct)
    {
        if (!await PublicDoctors().AnyAsync(d => d.UserId == id && d.AcceptingBookings, ct))
            return Ok(Array.Empty<string>());
        var dates = await OpenSlots(id).Select(t => t.StartTime.AddHours(7).Date).Distinct().OrderBy(date => date).ToListAsync(ct);
        return Ok(dates.Select(date => date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)));
    }

    [HttpGet("doctors/{id:guid}/slots")]
    public async Task<IActionResult> Slots(Guid id,[FromQuery] DateOnly date,CancellationToken ct)
    {
        if(!await PublicDoctors().AnyAsync(d=>d.UserId==id && d.AcceptingBookings,ct))return Ok(Array.Empty<object>());
        var start=date.ToDateTime(TimeOnly.MinValue).AddHours(-7);var end=start.AddDays(1);
        return Ok(await OpenSlots(id).Where(t=>t.StartTime>=start && t.StartTime<end)
            .OrderBy(t=>t.StartTime).Select(t=>new{t.Id,t.StartTime,t.EndTime,Room=db.DoctorSchedules.Where(s=>s.Id==t.ScheduleId).Select(s=>s.Room).FirstOrDefault()}).ToListAsync(ct));
    }

    public record BookingInput(Guid TimeSlotId,[StringLength(2000)] string? Symptom);
    [Authorize(Policy="PatientOnly"),HttpPost("appointments")]
    public async Task<IActionResult> Book(BookingInput input,CancellationToken ct)
    {
        if(!Guid.TryParse(User.FindFirst("sub")?.Value,out var patientId))return Unauthorized();
        var patient=await db.PatientProfiles.Include(p=>p.User).FirstOrDefaultAsync(p=>p.UserId==patientId,ct);
        if(patient==null || string.IsNullOrWhiteSpace(patient.FullName) || patient.Dob==null || string.IsNullOrWhiteSpace(patient.Address) || string.IsNullOrWhiteSpace(patient.Gender) || string.IsNullOrWhiteSpace(patient.User.PhoneNumber) || (string.IsNullOrWhiteSpace(patient.IdentityCard) && string.IsNullOrWhiteSpace(patient.HealthInsuranceNumber)))return BadRequest(new{message="Vui lòng hoàn thiện thông tin cá nhân trước khi đặt lịch."});
        var doctorId=await db.TimeSlots.Where(t=>t.Id==input.TimeSlotId).Select(t=>(Guid?)t.DoctorId).FirstOrDefaultAsync(ct);if(doctorId==null)return NotFound();
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.Serializable,ct);
        await db.PatientProfiles.FromSqlInterpolated($"SELECT * FROM dbo.PatientProfiles WITH (UPDLOCK,HOLDLOCK) WHERE UserId={patientId}").LoadAsync(ct);
        await db.DoctorProfiles.FromSqlInterpolated($"SELECT * FROM dbo.DoctorProfiles WITH (UPDLOCK,HOLDLOCK) WHERE UserId={doctorId.Value}").LoadAsync(ct);
        var slot=await db.TimeSlots.FirstOrDefaultAsync(t=>t.Id==input.TimeSlotId,ct);
        if(slot==null || slot.StartTime<=DateTime.UtcNow || slot.IsBooked==true || !await PublicDoctors().AnyAsync(d=>d.UserId==slot.DoctorId && d.AcceptingBookings,ct) || !await db.DoctorSchedules.AnyAsync(s=>s.Id==slot.ScheduleId && s.IsActive,ct) || await db.Appointments.AnyAsync(a=>a.TimeSlotId==slot.Id && a.Status!="Cancelled",ct))return Conflict(new{message="Khung giờ không còn trống. Vui lòng chọn lại."});
        if(await db.Appointments.AnyAsync(a=>a.PatientId==patientId && a.Status!="Cancelled" && a.TimeSlot.StartTime<slot.EndTime && a.TimeSlot.EndTime>slot.StartTime,ct))return Conflict(new{message="Bạn đã có lịch hẹn trùng giờ."});
        var appointment=new Appointment{Id=Guid.NewGuid(),PatientId=patientId,TimeSlotId=slot.Id,Status="Pending",PaymentStatus="Unpaid",Symptom=input.Symptom};
        slot.IsBooked=true;db.Appointments.Add(appointment);await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);return Ok(new{appointment.Id,appointment.Status});
    }
    private IQueryable<Appointment> ConsultationVisits(Guid doctorId) =>
        db.Appointments.Where(a => a.TimeSlot.DoctorId == doctorId
            && a.TimeSlot.Doctor.Specialty.WorkspaceType == "Consultation");

    [Authorize(Roles = "Doctor"), HttpGet("doctor/visits")]
    public async Task<IActionResult> DoctorVisits([FromQuery] DateOnly? date, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var doctorId)) return Unauthorized();
        var query = ConsultationVisits(doctorId).AsNoTracking();
        if (date is DateOnly day)
        {
            var start = day.ToDateTime(TimeOnly.MinValue).AddHours(-7);
            var end = start.AddDays(1);
            query = query.Where(a => a.TimeSlot.StartTime >= start && a.TimeSlot.StartTime < end
                && (a.Status == "Confirmed" || a.Status == "CheckedIn" || a.Status == "InProgress" || a.Status == "Resumed" || a.Status == "AwaitingCLS" || a.Status == "WaitingReturn" || a.Status == "Completed"))
                .OrderBy(a => a.TimeSlot.StartTime);
        }
        else
        {
            query = query.Where(a => a.Status == "CheckedIn" || a.Status == "InProgress" || a.Status == "Resumed" || a.Status == "AwaitingCLS" || a.Status == "WaitingReturn" || a.Status == "Completed")
                .OrderBy(a => a.Status == "Completed").ThenByDescending(a => a.TimeSlot.StartTime);
        }
        var visits = await query
            .Select(a => new {
                a.Id, a.Status, a.Symptom, a.Patient.FullName, a.TimeSlot.StartTime,
                a.Patient.Dob, a.Patient.Gender, a.Patient.Address, a.Patient.User.PhoneNumber,
                a.Patient.BloodType, a.Patient.BackgroundDisease, a.Patient.Allergies,
                a.Patient.HeightCm, a.Patient.WeightKg, a.Patient.HealthInsuranceNumber, a.Patient.HealthInsuranceExpiry,
                Steps = db.ExamReferrals.Where(r => r.AppointmentId == a.Id).OrderBy(r => r.Sequence)
                    .Select(r => r.Status).ToList(),
                Records = a.MedicalRecords.OrderBy(r => r.Id).Select(r => new { r.Diagnosis, r.ClinicalNotes, r.Prescription }).ToList()
            }).ToListAsync(ct);
        return Ok(visits);
    }

    [Authorize(Roles = "Doctor"), HttpPut("doctor/visits/{id:guid}/{operation:regex(^(start|dispatch|return|resume)$)}")]
    public async Task<IActionResult> Transition(Guid id, string operation, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var doctorId)) return Unauthorized();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serialize start/resume across tabs for this doctor.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT UserId FROM dbo.DoctorProfiles WITH (UPDLOCK,HOLDLOCK) WHERE UserId={doctorId}", ct);
        var visit = await db.Appointments.FromSqlInterpolated(
            $"SELECT * FROM dbo.Appointments WITH (UPDLOCK,HOLDLOCK) WHERE Id={id}")
            .Where(a => a.TimeSlot.DoctorId == doctorId && a.TimeSlot.Doctor.Specialty.WorkspaceType == "Consultation")
            .Include(a => a.TimeSlot).FirstOrDefaultAsync(ct);
        if (visit == null) return Conflict(new { message = "Lượt khám không thuộc bác sĩ này." });
        var referrals = db.ExamReferrals.Where(r => r.AppointmentId == id);
        switch (operation)
        {
            case "start":
            case "resume":
                var resume = operation == "resume";
                var target = resume ? "Resumed" : "InProgress";
                if (visit.Status == target) return NoContent();
                if (visit.Status != (resume ? "WaitingReturn" : "CheckedIn"))
                    return Conflict(new { message = "Bệnh nhân chưa được tiếp nhận hoặc chưa xác nhận quay lại." });
                var start = visit.TimeSlot.StartTime.AddHours(7).Date.AddHours(-7);
                if (await ConsultationVisits(doctorId).AnyAsync(a => a.Id != id && a.TimeSlot.StartTime >= start
                    && a.TimeSlot.StartTime < start.AddDays(1) && (a.Status == "InProgress" || a.Status == "Resumed"), ct))
                    return Conflict(new { message = "Hãy hoàn tất hoặc chuyển người đang khám đi cận lâm sàng trước." });
                visit.Status = target;
                break;
            case "dispatch":
                if ((visit.Status != "InProgress" && visit.Status != "Resumed") ||
                    !await referrals.AnyAsync(r => r.Status != "Reported", ct))
                    return Conflict(new { message = "Cần có chỉ định chưa trả kết quả để chuyển bệnh nhân." });
                visit.Status = "AwaitingCLS";
                break;
            case "return":
                if (visit.Status != "AwaitingCLS" || !await referrals.AnyAsync(ct)
                    || await referrals.AnyAsync(r => r.Status != "Reported", ct))
                    return Conflict(new { message = "Chưa nhận đủ kết quả cận lâm sàng." });
                visit.Status = "WaitingReturn";
                break;
            default: return BadRequest();
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return NoContent();
    }

    [Authorize(Roles = "Doctor"), HttpGet("doctor/visits/{id:guid}/history")]
    public async Task<IActionResult> VisitHistory(Guid id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var doctorId)) return Unauthorized();
        var current = await ConsultationVisits(doctorId).AsNoTracking()
            .Where(a => a.Id == id && (a.Status == "CheckedIn" || a.Status == "InProgress"
                || a.Status == "AwaitingCLS" || a.Status == "WaitingReturn" || a.Status == "Resumed" || a.Status == "Completed"))
            .Select(a => new { a.PatientId, a.TimeSlot.StartTime }).SingleOrDefaultAsync(ct);
        if (current == null) return NotFound();

        var history = await db.Appointments.AsNoTracking()
            .Where(a => a.PatientId == current.PatientId && a.Id != id && a.Status == "Completed"
                && a.TimeSlot.StartTime < current.StartTime && a.MedicalRecords.Any())
            .OrderByDescending(a => a.TimeSlot.StartTime)
            .Select(a => new {
                a.Id, a.TimeSlot.StartTime, a.Symptom, Doctor = a.TimeSlot.Doctor.User.FullName,
                Department = db.Departments.Where(d => d.Id == a.TimeSlot.Doctor.PrimaryDepartmentId)
                    .Select(d => d.Name).FirstOrDefault(),
                Records = a.MedicalRecords.OrderBy(r => r.Id).Select(r => new {
                    r.Diagnosis, r.ClinicalNotes, r.Prescription }).ToList(),
                Results = db.ExamReferrals.Where(r => r.AppointmentId == a.Id && r.Status == "Reported")
                    .OrderBy(r => r.Sequence).Select(r => new { r.Service, r.Result, Files = r.Files.Select(f => new { f.Id, f.Name, f.ContentType, f.Size }).ToList() }).ToList()
            }).AsSplitQuery().ToListAsync(ct);
        return Ok(history);
    }

    public class VisitNotes
    {
        public Guid? Revision { get; set; }
        [StringLength(500)] public string? Diagnosis { get; set; }
        [StringLength(4000)] public string? History { get; set; }
        [StringLength(4000)] public string? Findings { get; set; }
        [StringLength(4000)] public string? Prescription { get; set; }
        [StringLength(4000)] public string? Treatment { get; set; }
        [StringLength(4000)] public string? Advice { get; set; }
        [Range(1, 999)] public int? Systolic { get; set; }
        [Range(1, 999)] public int? Diastolic { get; set; }
        [Range(1, 999)] public int? Pulse { get; set; }
        [Range(0, 100)] public decimal? Temperature { get; set; }
        [Range(0, 100)] public decimal? Spo2 { get; set; }
        [Range(0.01, 999)] public decimal? WeightKg { get; set; }
        [Range(0.01, 999)] public decimal? HeightCm { get; set; }
    }

    [Authorize(Roles = "Doctor"), HttpPut("doctor/visits/{id:guid}/draft")]
    public Task<IActionResult> SaveDraft(Guid id, VisitNotes input, CancellationToken ct) =>
        WriteNotes(id, input, false, ct);

    [Authorize(Roles = "Doctor"), HttpPut("doctor/visits/{id:guid}/conclusion")]
    public Task<IActionResult> CompleteVisit(Guid id, VisitNotes input, CancellationToken ct) =>
        WriteNotes(id, input, true, ct);

    private async Task<IActionResult> WriteNotes(Guid id, VisitNotes input, bool complete, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var doctorId)) return Unauthorized();
        if (complete && (string.IsNullOrWhiteSpace(input.Diagnosis)
            || string.IsNullOrWhiteSpace(input.Findings)))
            return BadRequest(new { message = "Cần nhập kết quả khám và chẩn đoán trước khi hoàn tất." });
        if (complete && input.Systolic.HasValue != input.Diastolic.HasValue)
            return BadRequest(new { message = "Nhập đủ hai chỉ số huyết áp hoặc để trống cả hai." });

        // Serialize writes with referral creation on the same appointment.
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var visit = await db.Appointments.FromSqlInterpolated(
            $"SELECT * FROM dbo.Appointments WITH (UPDLOCK,HOLDLOCK) WHERE Id={id}")
            .Where(a => a.TimeSlot.DoctorId == doctorId && a.TimeSlot.Doctor.Specialty.WorkspaceType == "Consultation")
            .FirstOrDefaultAsync(ct);
        if (visit == null) return NotFound();
        if (visit.Status != "InProgress" && visit.Status != "Resumed" && (complete || visit.Status != "AwaitingCLS"))
            return Conflict(new { message = "Chỉ lưu bệnh án khi lượt khám đang diễn ra." });
        if (complete && await db.ExamReferrals.AnyAsync(r => r.AppointmentId == id && r.Status != "Reported", ct))
            return Conflict(new { message = "Chờ tất cả chỉ định trả kết quả trước khi hoàn tất. Bạn vẫn có thể lưu nháp." });

        var record = await db.MedicalRecords.SingleOrDefaultAsync(r => r.AppointmentId == id, ct);
        Guid? revision = null;
        if (record != null)
        {
            using var doc = System.Text.Json.JsonDocument.Parse(record.ClinicalNotes ?? "{}");
            if (!doc.RootElement.TryGetProperty("revision", out var token) || !token.TryGetGuid(out var previous))
                return Conflict(new { message = "Không thể ghi đè bệnh án cũ." });
            revision = previous;
        }
        if (revision != input.Revision)
            return Conflict(new { message = "Bản nháp đã thay đổi ở cửa sổ khác. Hãy tải lại trước khi sửa tiếp." });
        if (record == null)
        {
            record = new MedicalRecord { Id = Guid.NewGuid(), AppointmentId = id };
            db.MedicalRecords.Add(record);
        }
        var notes = new {
            version = 1, revision = Guid.NewGuid(), savedAt = DateTime.UtcNow, draft = !complete,
            history = input.History?.Trim(), findings = input.Findings?.Trim(),
            treatment = input.Treatment?.Trim(), advice = input.Advice?.Trim(),
            systolic = input.Systolic, diastolic = input.Diastolic, pulse = input.Pulse,
            temperature = input.Temperature, spo2 = input.Spo2, heightCm = input.HeightCm, weightKg = input.WeightKg
        };
        record.ClinicalNotes = System.Text.Json.JsonSerializer.Serialize(notes);
        record.Diagnosis = input.Diagnosis?.Trim() ?? "";
        record.Prescription = input.Prescription?.Trim();
        if (complete) visit.Status = "Completed";
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Ok(new { record.Diagnosis, record.ClinicalNotes, record.Prescription });
    }

    [Authorize(Policy = "PatientOnly"), HttpGet("appointments/{id:guid}/results")]
    public async Task<IActionResult> PatientResults(Guid id, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var patient)) return Unauthorized();
        var visit = await db.Appointments.AsNoTracking()
            .Where(a => a.Id == id && a.PatientId == patient && a.Status == "Completed")
            .Select(a => new {
                Records = a.MedicalRecords.OrderBy(r => r.Id).Select(r => new {
                    r.Diagnosis, r.ClinicalNotes, r.Prescription }).ToList(),
                Results = db.ExamReferrals.Where(r => r.AppointmentId == a.Id && r.Status == "Reported")
                    .OrderBy(r => r.Sequence).Select(r => new {
                        r.Id, r.Service, r.Result,
                        Files = r.Files.Select(f => new { f.Id, f.Name, f.ContentType, f.Size }).ToList()
                    }).ToList()
            }).AsSplitQuery().SingleOrDefaultAsync(ct);
        if (visit == null) return NotFound();
        return Ok(new {
            Records = visit.Records.Select(r => PatientFields(r.ClinicalNotes, r.Diagnosis, r.Prescription))
                .Where(fields => fields.Count > 0),
            visit.Results
        });
    }

    private static Dictionary<string, string> PatientFields(string? notes, string? diagnosis, string? prescription)
    {
        var fields = new Dictionary<string, string>();
        void Add(string label, string? value, string unit = "")
        {
            if (!string.IsNullOrWhiteSpace(value)) fields[label] = value.Trim() + unit;
        }
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(notes ?? "{}");
            var root = doc.RootElement;
            if (root.ValueKind == System.Text.Json.JsonValueKind.Object)
            {
                string? Read(string key) => root.TryGetProperty(key, out var v) ? v.ToString() : null;
                if (Read("draft") == "True") return fields;
                if (Read("systolic") is { Length: > 0 } high && Read("diastolic") is { Length: > 0 } low)
                    Add("Huyết áp", $"{high}/{low}", " mmHg");
                Add("Mạch", Read("pulse"), " lần/phút");
                Add("Nhiệt độ", Read("temperature"), " °C");
                Add("SpO₂", Read("spo2"), "%");
                Add("Chiều cao", Read("heightCm"), " cm");
                Add("Cân nặng", Read("weightKg"), " kg");
                Add("Diễn biến bệnh", Read("history"));
                Add("Khám lâm sàng", Read("findings"));
                Add("Chẩn đoán", diagnosis);
                Add("Hướng điều trị", Read("treatment"));
                Add("Đơn thuốc", prescription);
                Add("Lời dặn", Read("advice"));
                return fields;
            }
        }
        catch (System.Text.Json.JsonException) { /* Older visits contain plain text. */ }
        Add("Khám lâm sàng", notes);
        Add("Chẩn đoán", diagnosis);
        Add("Đơn thuốc", prescription);
        return fields;
    }

    [Authorize(Policy="PatientOnly"),HttpGet("appointments")]
    public async Task<IActionResult> MyAppointments(CancellationToken ct)
    {
        if(!Guid.TryParse(User.FindFirst("sub")?.Value,out var id))return Unauthorized();
        return Ok(await db.Appointments.AsNoTracking().Where(a=>a.PatientId==id).OrderByDescending(a=>a.TimeSlot.StartTime).Select(a=>new{a.Id,a.Status,a.Symptom,
            Room = db.DoctorSchedules.Where(s => s.Id == a.TimeSlot.ScheduleId).Select(s => s.Room).FirstOrDefault(),
            a.TimeSlot.StartTime,a.TimeSlot.EndTime,DoctorId=a.TimeSlot.DoctorId,DoctorName=a.TimeSlot.Doctor.User.FullName,DepartmentName=db.Departments.Where(d=>d.Id==a.TimeSlot.Doctor.PrimaryDepartmentId).Select(d=>d.Name).FirstOrDefault()}).ToListAsync(ct));
    }
}
