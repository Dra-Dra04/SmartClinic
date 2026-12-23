namespace SmartClinic.Domain.Entities;

public class ExamReferral
{
    public Guid Id { get; set; }
    public Guid AppointmentId { get; set; }
    public Appointment Appointment { get; set; } = null!;
    public int DepartmentId { get; set; }
    public Department Department { get; set; } = null!;
    public int Sequence { get; set; }
    public string Service { get; set; } = "";
    public string? Reason { get; set; }
    public string Status { get; set; } = "Pending";
    public Guid? AssigneeId { get; set; }
    public string? AssigneeName { get; set; }
    public string? Room { get; set; }
    public string? Result { get; set; }
    public ICollection<ExamReferralFile> Files { get; set; } = new List<ExamReferralFile>();
}

public class ExamReferralFile
{
    public Guid Id { get; set; }
    public Guid ReferralId { get; set; }
    public ExamReferral Referral { get; set; } = null!;
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public int Size { get; set; }
    public byte[] Content { get; set; } = [];
}
