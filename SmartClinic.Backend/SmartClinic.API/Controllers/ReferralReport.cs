using System.IO.Compression;
using SmartClinic.Domain.Entities;

namespace SmartClinic.API.Controllers;

public sealed class ReferralReport
{
    public string? Technique { get; set; }
    public string? Findings { get; set; }
    public string? Conclusion { get; set; }
    public string? Recommendation { get; set; }
    public List<IFormFile> Files { get; set; } = [];

    public string Summary() => string.Join("\n\n", new[] {
        ("Kỹ thuật", Technique), ("Kết quả", Findings), ("Kết luận", Conclusion), ("Đề nghị", Recommendation)
    }.Where(x => !string.IsNullOrWhiteSpace(x.Item2)).Select(x => x.Item1 + ": " + x.Item2!.Trim()));

    public static async Task<ExamReferralFile?> ReadFile(IFormFile file, Guid id, CancellationToken ct)
    {
        var name = Path.GetFileName(file.FileName);
        if (file.Length is < 1 or > 10485760 || name.Length is < 1 or > 200 || name.Any(char.IsControl)) return null;
        var bytes = new byte[(int)file.Length];
        await using var stream = file.OpenReadStream();
        await stream.ReadExactlyAsync(bytes, ct);
        var type = Path.GetExtension(name).ToLowerInvariant() switch {
            ".png" when bytes.AsSpan().StartsWith(new byte[]{137,80,78,71,13,10,26,10}) => "image/png",
            ".jpg" or ".jpeg" when bytes.AsSpan().StartsWith(new byte[]{255,216,255}) => "image/jpeg",
            ".pdf" when bytes.AsSpan().StartsWith("%PDF-"u8) => "application/pdf",
            ".doc" when bytes.AsSpan().StartsWith(new byte[]{208,207,17,224,161,177,26,225}) => "application/msword",
            ".docx" when IsWordDocument(bytes) => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            _ => null
        };
        return type == null ? null : new ExamReferralFile {
            Id = Guid.NewGuid(), ReferralId = id, Name = name, Size = bytes.Length, ContentType = type, Content = bytes
        };
    }

    private static bool IsWordDocument(byte[] bytes)
    {
        try {
            using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
            return zip.GetEntry("[Content_Types].xml") != null && zip.GetEntry("word/document.xml") != null
                && zip.GetEntry("word/vbaProject.bin") == null;
        } catch (InvalidDataException) { return false; }
    }
}
