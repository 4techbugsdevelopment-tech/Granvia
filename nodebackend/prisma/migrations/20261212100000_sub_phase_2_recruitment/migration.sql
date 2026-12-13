-- Granvia Phase 2 / Sub-Phase 2: recruitment, interviews and custom-duration payroll.
-- Additive migration. It intentionally stops instead of deleting or merging duplicate history.

IF COL_LENGTH('dbo.job_posts', 'custom_payment_days') IS NULL
  ALTER TABLE [dbo].[job_posts] ADD [custom_payment_days] INT NULL;

IF EXISTS (
  SELECT 1 FROM [dbo].[job_applications]
  GROUP BY [job_id], [guard_user_id]
  HAVING COUNT_BIG(*) > 1
)
  THROW 51000, 'Duplicate job applications exist for the same job and Associate. Reconcile them manually before applying Sub-Phase 2.', 1;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[job_applications]') AND name = N'job_applications_job_guard_unique')
  CREATE UNIQUE INDEX [job_applications_job_guard_unique]
    ON [dbo].[job_applications]([job_id], [guard_user_id]);

IF COL_LENGTH('dbo.interview_requests', 'scheduled_at') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [scheduled_at] DATETIME2 NULL;
IF COL_LENGTH('dbo.interview_requests', 'feedback') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [feedback] NVARCHAR(MAX) NULL;
IF COL_LENGTH('dbo.interview_requests', 'outcome') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [outcome] NVARCHAR(120) NULL;
IF COL_LENGTH('dbo.interview_requests', 'cancelled_at') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [cancelled_at] DATETIME2 NULL;
IF COL_LENGTH('dbo.interview_requests', 'completed_at') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [completed_at] DATETIME2 NULL;
IF COL_LENGTH('dbo.interview_requests', 'created_by_user_id') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [created_by_user_id] NVARCHAR(36) NULL;
IF COL_LENGTH('dbo.interview_requests', 'updated_by_user_id') IS NULL
  ALTER TABLE [dbo].[interview_requests] ADD [updated_by_user_id] NVARCHAR(36) NULL;

UPDATE [dbo].[interview_requests]
SET [status] = N'pending'
WHERE LOWER(LTRIM(RTRIM([status]))) = N'requested';

IF EXISTS (
  SELECT 1 FROM [dbo].[interview_requests]
  WHERE [employer_user_id] IS NOT NULL AND [company_id] IS NOT NULL
    AND LOWER([status]) IN (N'pending', N'accepted', N'scheduled')
  GROUP BY [employer_user_id], [company_id], [guard_user_id], [job_id]
  HAVING COUNT_BIG(*) > 1
)
  THROW 51001, 'Duplicate active interview requests exist. Resolve them manually before applying Sub-Phase 2.', 1;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[interview_requests]') AND name = N'interview_requests_active_unique')
  CREATE UNIQUE INDEX [interview_requests_active_unique]
    ON [dbo].[interview_requests]([employer_user_id], [company_id], [guard_user_id], [job_id])
    WHERE [employer_user_id] IS NOT NULL
      AND [company_id] IS NOT NULL
      AND [status] IN (N'requested', N'pending', N'accepted', N'scheduled');

IF OBJECT_ID(N'[dbo].[interview_request_audits]', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[interview_request_audits] (
    [id] NVARCHAR(36) NOT NULL,
    [interview_request_id] NVARCHAR(36) NOT NULL,
    [actor_user_id] NVARCHAR(36) NULL,
    [action] NVARCHAR(80) NOT NULL,
    [old_status] NVARCHAR(30) NULL,
    [new_status] NVARCHAR(30) NULL,
    [snapshot] NVARCHAR(MAX) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [interview_request_audits_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [interview_request_audits_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [interview_request_audits_request_fkey] FOREIGN KEY ([interview_request_id]) REFERENCES [dbo].[interview_requests]([id])
  );
  CREATE INDEX [interview_request_audits_request_created_idx]
    ON [dbo].[interview_request_audits]([interview_request_id], [created_at]);
  CREATE INDEX [interview_request_audits_actor_created_idx]
    ON [dbo].[interview_request_audits]([actor_user_id], [created_at]);
END;

IF COL_LENGTH('dbo.payroll_periods', 'payment_frequency') IS NULL
  ALTER TABLE [dbo].[payroll_periods] ADD [payment_frequency] NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.payroll_periods', 'custom_duration_days') IS NULL
  ALTER TABLE [dbo].[payroll_periods] ADD [custom_duration_days] INT NULL;

UPDATE [dbo].[payroll_periods]
SET [payment_frequency] = CASE
  WHEN DATEDIFF(DAY, [period_start], [period_end]) + 1 = 7 THEN N'Weekly'
  WHEN DAY([period_start]) = 1 AND [period_end] = EOMONTH([period_start]) THEN N'Monthly'
  ELSE NULL
END
WHERE [payment_frequency] IS NULL;

IF COL_LENGTH('dbo.payroll_results', 'regular_period_key') IS NULL
  ALTER TABLE [dbo].[payroll_results] ADD [regular_period_key] NVARCHAR(120) NULL;

IF EXISTS (
  SELECT 1
  FROM [dbo].[payroll_results] r
  INNER JOIN [dbo].[payroll_runs] pr ON pr.[id] = r.[run_id]
  WHERE pr.[run_type] = N'regular'
  GROUP BY pr.[period_id], r.[application_id]
  HAVING COUNT_BIG(*) > 1
)
  THROW 51002, 'Duplicate regular payroll results exist for the same period and application. Reconcile them manually before applying Sub-Phase 2.', 1;

UPDATE r
SET [regular_period_key] = CONCAT(pr.[period_id], N':', r.[application_id])
FROM [dbo].[payroll_results] r
INNER JOIN [dbo].[payroll_runs] pr ON pr.[id] = r.[run_id]
WHERE pr.[run_type] = N'regular' AND r.[regular_period_key] IS NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[payroll_results]') AND name = N'payroll_results_regular_period_unique')
  CREATE UNIQUE INDEX [payroll_results_regular_period_unique]
    ON [dbo].[payroll_results]([regular_period_key])
    WHERE [regular_period_key] IS NOT NULL;

-- Rolling-deployment protection: an older backend does not send regular_period_key.
-- The trigger derives it inside the same SQL transaction so the filtered unique
-- index still prevents a duplicate regular result across retries/restarts.
EXEC(N'
CREATE OR ALTER TRIGGER [dbo].[trg_payroll_results_regular_period_key]
ON [dbo].[payroll_results]
AFTER INSERT, UPDATE
AS
BEGIN
  SET NOCOUNT ON;
  UPDATE r
  SET [regular_period_key] = CONCAT(pr.[period_id], N'':'', r.[application_id])
  FROM [dbo].[payroll_results] r
  INNER JOIN inserted i ON i.[id] = r.[id]
  INNER JOIN [dbo].[payroll_runs] pr ON pr.[id] = r.[run_id]
  WHERE pr.[run_type] = N''regular'' AND r.[regular_period_key] IS NULL;
END');
