namespace SmartClinic.Domain.Entities;

public class ClinicalService
{
    public int Id { get; set; }
    public int DepartmentId { get; set; }
    public Department Department { get; set; } = null!;
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string ServiceType { get; set; } = "";
    public decimal? Price { get; set; }
    public bool RequiresPayment { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}
