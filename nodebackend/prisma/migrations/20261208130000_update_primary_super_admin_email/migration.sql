BEGIN TRY
BEGIN TRAN;

DECLARE @TargetEmail NVARCHAR(255) = N'admin@granvia.llc';
DECLARE @TargetUserId NVARCHAR(36);
DECLARE @CurrentEmail NVARCHAR(255);
DECLARE @EligibleAdminCount INT;

-- Treat an already-updated real Super Admin as an idempotent success. A row
-- owned by another role (or by a review account) is a uniqueness conflict.
SELECT
    @TargetUserId = [id],
    @CurrentEmail = LOWER(LTRIM(RTRIM([email])))
FROM [dbo].[users]
WHERE LOWER(LTRIM(RTRIM([email]))) = @TargetEmail
  AND [role] = N'super_admin'
  AND [account_status] = N'active'
  AND ISNULL([is_review_account], 0) = 0;

IF @TargetUserId IS NULL
BEGIN
    IF EXISTS (
        SELECT 1
        FROM [dbo].[users]
        WHERE LOWER(LTRIM(RTRIM([email]))) = @TargetEmail
    )
        THROW 51000, 'Cannot assign admin@granvia.llc because another user already owns that email address.', 1;

    SELECT @EligibleAdminCount = COUNT(*)
    FROM [dbo].[users]
    WHERE [role] = N'super_admin'
      AND [account_status] = N'active'
      AND ISNULL([is_review_account], 0) = 0;

    IF @EligibleAdminCount <> 1
        THROW 51001, 'Primary Super Admin email was not changed: expected exactly one active non-review Super Admin account.', 1;

    SELECT
        @TargetUserId = [id],
        @CurrentEmail = LOWER(LTRIM(RTRIM([email])))
    FROM [dbo].[users]
    WHERE [role] = N'super_admin'
      AND [account_status] = N'active'
      AND ISNULL([is_review_account], 0) = 0;

    -- Password/reset and login OTP records issued for the old address must not
    -- remain usable after the identity email changes.
    IF OBJECT_ID(N'dbo.password_reset_tokens', N'U') IS NOT NULL
        DELETE FROM [dbo].[password_reset_tokens]
        WHERE LOWER(LTRIM(RTRIM([email]))) IN (@CurrentEmail, @TargetEmail);

    IF OBJECT_ID(N'dbo.email_otps', N'U') IS NOT NULL
        DELETE FROM [dbo].[email_otps]
        WHERE [user_id] = @TargetUserId
           OR LOWER(LTRIM(RTRIM([email]))) IN (@CurrentEmail, @TargetEmail);

    UPDATE [dbo].[users]
    SET [email] = @TargetEmail,
        [updated_at] = SYSUTCDATETIME()
    WHERE [id] = @TargetUserId;
END;

-- Preserve every dependent row by keeping users.id unchanged, but require a
-- fresh login so no existing session continues with the previous identity.
IF OBJECT_ID(N'dbo.personal_access_tokens', N'U') IS NOT NULL
    DELETE FROM [dbo].[personal_access_tokens]
    WHERE [tokenable_id] = @TargetUserId;

COMMIT TRAN;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRAN;
    THROW;
END CATCH
