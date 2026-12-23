SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.ExamReferralFiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ExamReferralFiles (
        Id uniqueidentifier NOT NULL PRIMARY KEY,
        ReferralId uniqueidentifier NOT NULL REFERENCES dbo.ExamReferrals(Id),
        Name nvarchar(200) NOT NULL,
        ContentType varchar(100) NOT NULL,
        Size int NOT NULL CHECK (Size BETWEEN 1 AND 10485760),
        Content varbinary(max) NOT NULL,
        CreatedAtUtc datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_ExamReferralFiles_ReferralId ON dbo.ExamReferralFiles(ReferralId);
END;
