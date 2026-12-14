-- Granvia Phase 2 / Sub-Phase 3: immutable salary revisions and dynamic agreements.
-- Additive only. Existing job, salary, application and agreement identifiers are preserved.

IF OBJECT_ID(N'[dbo].[job_salary_revisions]', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[job_salary_revisions] (
    [id] NVARCHAR(36) NOT NULL,
    [job_id] NVARCHAR(36) NOT NULL,
    [source_structure_id] NVARCHAR(36) NULL,
    [version] INT NOT NULL,
    [effective_from] DATE NOT NULL,
    [effective_until] DATE NULL,
    [payment_frequency] NVARCHAR(30) NOT NULL,
    [structure_snapshot] NVARCHAR(MAX) NOT NULL,
    [gross_amount] DECIMAL(12,2) NOT NULL,
    [deduction_amount] DECIMAL(12,2) NOT NULL,
    [net_amount] DECIMAL(12,2) NOT NULL,
    [employer_contribution] DECIMAL(12,2) NOT NULL,
    [employer_cost] DECIMAL(12,2) NOT NULL,
    [annual_ctc] DECIMAL(14,2) NOT NULL,
    [calculation_version] INT NOT NULL,
    [change_reason] NVARCHAR(1000) NULL,
    [created_by_user_id] NVARCHAR(36) NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [job_salary_revisions_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [job_salary_revisions_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [job_salary_revisions_job_fkey] FOREIGN KEY ([job_id]) REFERENCES [dbo].[job_posts]([id]) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX [job_salary_revisions_job_version_unique] ON [dbo].[job_salary_revisions]([job_id], [version]);
  CREATE INDEX [job_salary_revisions_effective_idx] ON [dbo].[job_salary_revisions]([job_id], [effective_from], [effective_until]);
  CREATE UNIQUE INDEX [job_salary_revisions_current_unique] ON [dbo].[job_salary_revisions]([job_id]) WHERE [effective_until] IS NULL;
END;

-- Preserve the salary structure that exists at migration time as revision 1.
INSERT INTO [dbo].[job_salary_revisions] (
  [id], [job_id], [source_structure_id], [version], [effective_from], [effective_until],
  [payment_frequency], [structure_snapshot], [gross_amount], [deduction_amount], [net_amount],
  [employer_contribution], [employer_cost], [annual_ctc], [calculation_version], [change_reason], [created_by_user_id]
)
SELECT
  CONVERT(NVARCHAR(36), NEWID()), s.[job_id], s.[id], 1,
  COALESCE(j.[start_date], CONVERT(DATE, s.[created_at])), NULL,
  COALESCE(NULLIF(j.[payment_type], N''), N'Monthly'),
  (
    SELECT
      COALESCE(NULLIF(j.[payment_type], N''), N'Monthly') AS [payment_frequency],
      s.[gross_monthly] AS [gross_monthly], s.[deductions_monthly] AS [deductions_monthly],
      s.[net_monthly] AS [net_monthly], s.[employer_contributions_monthly] AS [employer_contributions_monthly],
      s.[employer_cost_monthly] AS [employer_cost_monthly], s.[annual_ctc] AS [annual_ctc],
      s.[calculation_version] AS [calculation_version],
      JSON_QUERY((
        SELECT c.[code], c.[name], c.[category], c.[calculation_type], c.[fixed_amount], c.[percentage],
          c.[percentage_basis], c.[monthly_amount], c.[enabled], c.[classification], c.[statutory_code],
          c.[applicability_min_gross], c.[applicability_max_gross], c.[monthly_cap], c.[is_custom], c.[sort_order]
        FROM [dbo].[job_salary_components] c
        WHERE c.[structure_id] = s.[id]
        ORDER BY c.[sort_order], c.[id]
        FOR JSON PATH
      )) AS [components]
    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
  ),
  s.[gross_monthly], s.[deductions_monthly], s.[net_monthly], s.[employer_contributions_monthly],
  s.[employer_cost_monthly], s.[annual_ctc], s.[calculation_version],
  N'Baseline revision created during Sub-Phase 3 migration.', j.[employer_user_id]
FROM [dbo].[job_salary_structures] s
JOIN [dbo].[job_posts] j ON j.[id] = s.[job_id]
WHERE NOT EXISTS (SELECT 1 FROM [dbo].[job_salary_revisions] r WHERE r.[job_id] = s.[job_id]);

IF COL_LENGTH('dbo.job_applications', 'salary_revision_id') IS NULL
  ALTER TABLE [dbo].[job_applications] ADD [salary_revision_id] NVARCHAR(36) NULL;
IF COL_LENGTH('dbo.job_applications', 'salary_snapshot') IS NULL
  ALTER TABLE [dbo].[job_applications] ADD [salary_snapshot] NVARCHAR(MAX) NULL;
IF COL_LENGTH('dbo.job_applications', 'salary_assigned_at') IS NULL
  ALTER TABLE [dbo].[job_applications] ADD [salary_assigned_at] DATETIME2 NULL;
IF COL_LENGTH('dbo.job_applications', 'employment_started_at') IS NULL
  ALTER TABLE [dbo].[job_applications] ADD [employment_started_at] DATETIME2 NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[job_applications]') AND name = N'job_applications_salary_revision_idx')
  CREATE INDEX [job_applications_salary_revision_idx] ON [dbo].[job_applications]([salary_revision_id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'job_applications_salary_revision_fkey')
  ALTER TABLE [dbo].[job_applications] ADD CONSTRAINT [job_applications_salary_revision_fkey]
    FOREIGN KEY ([salary_revision_id]) REFERENCES [dbo].[job_salary_revisions]([id]);

IF COL_LENGTH('dbo.agreements', 'version') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [version] INT NOT NULL CONSTRAINT [agreements_version_df] DEFAULT 1;
IF COL_LENGTH('dbo.agreements', 'salary_revision_id') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [salary_revision_id] NVARCHAR(36) NULL;
IF COL_LENGTH('dbo.agreements', 'employment_snapshot') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [employment_snapshot] NVARCHAR(MAX) NULL;
IF COL_LENGTH('dbo.agreements', 'document_path') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [document_path] NVARCHAR(1000) NULL;
IF COL_LENGTH('dbo.agreements', 'document_hash') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [document_hash] NVARCHAR(128) NULL;
IF COL_LENGTH('dbo.agreements', 'generated_at') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [generated_at] DATETIME2 NULL;
IF COL_LENGTH('dbo.agreements', 'generated_by_user_id') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [generated_by_user_id] NVARCHAR(36) NULL;
IF COL_LENGTH('dbo.agreements', 'supersedes_agreement_id') IS NULL
  ALTER TABLE [dbo].[agreements] ADD [supersedes_agreement_id] NVARCHAR(36) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[agreements]') AND name = N'agreements_employment_version_idx')
  CREATE INDEX [agreements_employment_version_idx] ON [dbo].[agreements]([job_id], [guard_user_id], [version]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'[dbo].[agreements]') AND name = N'agreements_salary_revision_idx')
  CREATE INDEX [agreements_salary_revision_idx] ON [dbo].[agreements]([salary_revision_id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'agreements_salary_revision_fkey')
  ALTER TABLE [dbo].[agreements] ADD CONSTRAINT [agreements_salary_revision_fkey]
    FOREIGN KEY ([salary_revision_id]) REFERENCES [dbo].[job_salary_revisions]([id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'agreements_supersedes_fkey')
  ALTER TABLE [dbo].[agreements] ADD CONSTRAINT [agreements_supersedes_fkey]
    FOREIGN KEY ([supersedes_agreement_id]) REFERENCES [dbo].[agreements]([id]);

IF OBJECT_ID(N'[dbo].[agreement_audit_events]', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[agreement_audit_events] (
    [id] NVARCHAR(36) NOT NULL,
    [agreement_id] NVARCHAR(36) NOT NULL,
    [actor_user_id] NVARCHAR(36) NULL,
    [action] NVARCHAR(80) NOT NULL,
    [metadata] NVARCHAR(MAX) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [agreement_audit_events_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [agreement_audit_events_pkey] PRIMARY KEY ([id]),
    CONSTRAINT [agreement_audit_events_agreement_fkey] FOREIGN KEY ([agreement_id]) REFERENCES [dbo].[agreements]([id])
  );
  CREATE INDEX [agreement_audit_events_agreement_created_idx] ON [dbo].[agreement_audit_events]([agreement_id], [created_at]);
  CREATE INDEX [agreement_audit_events_actor_created_idx] ON [dbo].[agreement_audit_events]([actor_user_id], [created_at]);
END;
