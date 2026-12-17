SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.RefreshTokens','IdleUntilUtc') IS NULL
    ALTER TABLE dbo.RefreshTokens ADD IdleUntilUtc datetime2 NULL, AccountVersion uniqueidentifier NULL, Role nvarchar(50) NULL;
COMMIT;
