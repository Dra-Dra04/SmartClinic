using Microsoft.EntityFrameworkCore;
using SmartClinic.Domain.Entities;

namespace SmartClinic.Infrastructure.Data;

public partial class ApplicationDbContext
{
    public DbSet<ClinicalService> ClinicalServices => Set<ClinicalService>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<ExamReferral> ExamReferrals => Set<ExamReferral>();
    public DbSet<DoctorSchedule> DoctorSchedules => Set<DoctorSchedule>();

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder)
    {
        var file = modelBuilder.Entity<ExamReferralFile>();
        file.ToTable("ExamReferralFiles");
        file.HasOne(f => f.Referral).WithMany(r => r.Files).HasForeignKey(f => f.ReferralId).OnDelete(DeleteBehavior.Restrict);
        var service = modelBuilder.Entity<ClinicalService>();
        service.ToTable("ClinicalServices");
        service.Property(x => x.Code).HasMaxLength(50).IsUnicode(false);
        service.Property(x => x.ServiceType).HasMaxLength(30).IsUnicode(false);
        service.Property(x => x.Name).HasMaxLength(300);
        service.Property(x => x.Price).HasPrecision(18, 2);
        service.Property(x => x.CreatedAtUtc).ValueGeneratedOnAdd();
        service.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);

        modelBuilder.Entity<Department>().ToTable("Departments");
        modelBuilder.Entity<Department>().Property(x => x.Code).HasMaxLength(50).IsUnicode(false);
        modelBuilder.Entity<Department>().Property(x => x.Name).HasMaxLength(200);
        modelBuilder.Entity<DoctorSchedule>().ToTable("DoctorSchedules");
        modelBuilder.Entity<DoctorSchedule>().Property(x => x.Room).HasMaxLength(100);
        modelBuilder.Entity<DoctorSchedule>().HasOne<DoctorProfile>().WithMany().HasForeignKey(x => x.DoctorId).OnDelete(DeleteBehavior.Restrict);
        modelBuilder.Entity<TimeSlot>().HasOne<DoctorSchedule>().WithMany().HasForeignKey(x => x.ScheduleId).OnDelete(DeleteBehavior.Restrict);
        modelBuilder.Entity<DoctorProfile>().HasOne<Department>().WithMany().HasForeignKey(x => x.PrimaryDepartmentId).OnDelete(DeleteBehavior.Restrict);
        modelBuilder.Entity<DoctorProfile>().Property(x => x.Title).HasMaxLength(150);
        modelBuilder.Entity<DoctorProfile>().Property(x => x.Position).HasMaxLength(255);
        modelBuilder.Entity<DoctorProfile>().Property(x => x.PhotoContentType).HasMaxLength(50);
    }
}
