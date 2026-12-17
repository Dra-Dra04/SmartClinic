SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.ExamReferrals', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ExamReferrals (
        Id uniqueidentifier NOT NULL PRIMARY KEY,
        AppointmentId uniqueidentifier NOT NULL REFERENCES dbo.Appointments(Id),
        DepartmentId int NOT NULL REFERENCES dbo.Departments(Id),
        Sequence int NOT NULL,
        Service nvarchar(200) NOT NULL,
        Reason nvarchar(2000) NULL,
        Status nvarchar(20) NOT NULL CHECK (Status IN ('Pending','Accepted','Performed','Reported')),
        AssigneeId uniqueidentifier NULL REFERENCES dbo.DoctorProfiles(UserId),
        AssigneeName nvarchar(256) NULL,
        Room nvarchar(100) NULL,
        Result nvarchar(4000) NULL,
        UNIQUE (AppointmentId, Sequence)
    );
    CREATE INDEX IX_ExamReferrals_Department ON dbo.ExamReferrals(DepartmentId, Status);
END;
COMMIT;
