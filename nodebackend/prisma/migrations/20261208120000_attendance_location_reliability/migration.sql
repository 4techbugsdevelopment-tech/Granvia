-- Backward-compatible attendance location reliability rollout.
-- Existing attendance and site coordinates are preserved. New evidence is nullable.

IF COL_LENGTH('company_sites', 'location_verification_status') IS NULL
  ALTER TABLE [company_sites] ADD [location_verification_status] NVARCHAR(30) NOT NULL CONSTRAINT [company_sites_location_verification_status_df] DEFAULT 'legacy_unverified';
IF COL_LENGTH('company_sites', 'location_verified_by') IS NULL ALTER TABLE [company_sites] ADD [location_verified_by] NVARCHAR(36) NULL;
IF COL_LENGTH('company_sites', 'location_verified_at') IS NULL ALTER TABLE [company_sites] ADD [location_verified_at] DATETIME2 NULL;
IF COL_LENGTH('company_sites', 'coordinate_source') IS NULL ALTER TABLE [company_sites] ADD [coordinate_source] NVARCHAR(40) NULL;
IF COL_LENGTH('company_sites', 'resolved_address') IS NULL ALTER TABLE [company_sites] ADD [resolved_address] NVARCHAR(1000) NULL;
IF COL_LENGTH('company_sites', 'locality') IS NULL ALTER TABLE [company_sites] ADD [locality] NVARCHAR(200) NULL;
IF COL_LENGTH('company_sites', 'subdistrict') IS NULL ALTER TABLE [company_sites] ADD [subdistrict] NVARCHAR(200) NULL;
IF COL_LENGTH('company_sites', 'district') IS NULL ALTER TABLE [company_sites] ADD [district] NVARCHAR(200) NULL;
IF COL_LENGTH('company_sites', 'location_revision') IS NULL
  ALTER TABLE [company_sites] ADD [location_revision] INT NOT NULL CONSTRAINT [company_sites_location_revision_df] DEFAULT 1;

IF OBJECT_ID(N'company_site_location_revisions', N'U') IS NULL
BEGIN
  CREATE TABLE [company_site_location_revisions] (
    [id] NVARCHAR(36) NOT NULL,
    [site_id] NVARCHAR(36) NOT NULL,
    [company_id] NVARCHAR(36) NOT NULL,
    [employer_user_id] NVARCHAR(36) NULL,
    [changed_by] NVARCHAR(36) NULL,
    [revision] INT NOT NULL,
    [previous_latitude] DECIMAL(10,6) NULL,
    [previous_longitude] DECIMAL(10,6) NULL,
    [latitude] DECIMAL(10,6) NULL,
    [longitude] DECIMAL(10,6) NULL,
    [verification_status] NVARCHAR(30) NOT NULL,
    [coordinate_source] NVARCHAR(40) NULL,
    [resolved_address] NVARCHAR(1000) NULL,
    [reason] NVARCHAR(1000) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [company_site_location_revisions_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [company_site_location_revisions_pkey] PRIMARY KEY ([id])
  );
  CREATE INDEX [company_site_location_revisions_site_revision_idx] ON [company_site_location_revisions]([site_id], [revision]);
  CREATE INDEX [company_site_location_revisions_employer_created_idx] ON [company_site_location_revisions]([employer_user_id], [created_at]);
END;

IF COL_LENGTH('attendance_records', 'check_in_accuracy_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_in_accuracy_meters] DECIMAL(8,2) NULL;
IF COL_LENGTH('attendance_records', 'check_in_acquired_at') IS NULL ALTER TABLE [attendance_records] ADD [check_in_acquired_at] DATETIME2 NULL;
IF COL_LENGTH('attendance_records', 'check_in_permission_precision') IS NULL ALTER TABLE [attendance_records] ADD [check_in_permission_precision] NVARCHAR(20) NULL;
IF COL_LENGTH('attendance_records', 'check_in_mocked') IS NULL ALTER TABLE [attendance_records] ADD [check_in_mocked] BIT NULL;
IF COL_LENGTH('attendance_records', 'check_in_location_source') IS NULL ALTER TABLE [attendance_records] ADD [check_in_location_source] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_records', 'check_in_acquisition_duration_ms') IS NULL ALTER TABLE [attendance_records] ADD [check_in_acquisition_duration_ms] INT NULL;
IF COL_LENGTH('attendance_records', 'check_in_location_validation_status') IS NULL ALTER TABLE [attendance_records] ADD [check_in_location_validation_status] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_records', 'check_in_location_validation_code') IS NULL ALTER TABLE [attendance_records] ADD [check_in_location_validation_code] NVARCHAR(60) NULL;
IF COL_LENGTH('attendance_records', 'check_in_site_latitude') IS NULL ALTER TABLE [attendance_records] ADD [check_in_site_latitude] DECIMAL(10,6) NULL;
IF COL_LENGTH('attendance_records', 'check_in_site_longitude') IS NULL ALTER TABLE [attendance_records] ADD [check_in_site_longitude] DECIMAL(10,6) NULL;
IF COL_LENGTH('attendance_records', 'check_in_distance_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_in_distance_meters] DECIMAL(10,2) NULL;
IF COL_LENGTH('attendance_records', 'check_in_radius_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_in_radius_meters] INT NULL;
IF COL_LENGTH('attendance_records', 'check_out_accuracy_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_out_accuracy_meters] DECIMAL(8,2) NULL;
IF COL_LENGTH('attendance_records', 'check_out_acquired_at') IS NULL ALTER TABLE [attendance_records] ADD [check_out_acquired_at] DATETIME2 NULL;
IF COL_LENGTH('attendance_records', 'check_out_permission_precision') IS NULL ALTER TABLE [attendance_records] ADD [check_out_permission_precision] NVARCHAR(20) NULL;
IF COL_LENGTH('attendance_records', 'check_out_mocked') IS NULL ALTER TABLE [attendance_records] ADD [check_out_mocked] BIT NULL;
IF COL_LENGTH('attendance_records', 'check_out_location_source') IS NULL ALTER TABLE [attendance_records] ADD [check_out_location_source] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_records', 'check_out_acquisition_duration_ms') IS NULL ALTER TABLE [attendance_records] ADD [check_out_acquisition_duration_ms] INT NULL;
IF COL_LENGTH('attendance_records', 'check_out_location_validation_status') IS NULL ALTER TABLE [attendance_records] ADD [check_out_location_validation_status] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_records', 'check_out_location_validation_code') IS NULL ALTER TABLE [attendance_records] ADD [check_out_location_validation_code] NVARCHAR(60) NULL;
IF COL_LENGTH('attendance_records', 'check_out_site_latitude') IS NULL ALTER TABLE [attendance_records] ADD [check_out_site_latitude] DECIMAL(10,6) NULL;
IF COL_LENGTH('attendance_records', 'check_out_site_longitude') IS NULL ALTER TABLE [attendance_records] ADD [check_out_site_longitude] DECIMAL(10,6) NULL;
IF COL_LENGTH('attendance_records', 'check_out_distance_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_out_distance_meters] DECIMAL(10,2) NULL;
IF COL_LENGTH('attendance_records', 'check_out_radius_meters') IS NULL ALTER TABLE [attendance_records] ADD [check_out_radius_meters] INT NULL;
IF COL_LENGTH('attendance_records', 'location_policy_version') IS NULL ALTER TABLE [attendance_records] ADD [location_policy_version] INT NULL;
IF COL_LENGTH('attendance_records', 'attendance_exception_id') IS NULL ALTER TABLE [attendance_records] ADD [attendance_exception_id] NVARCHAR(36) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'attendance_records_attendance_exception_id_key' AND object_id = OBJECT_ID('attendance_records'))
  -- Defer column binding until the conditional ALTER TABLE above completes.
  -- Static CREATE INDEX fails with SQL Server error 207 when this column did
  -- not exist before the batch started.
  EXEC(N'CREATE UNIQUE INDEX [attendance_records_attendance_exception_id_key] ON [attendance_records]([attendance_exception_id]) WHERE [attendance_exception_id] IS NOT NULL');

IF COL_LENGTH('attendance_location_attempts', 'accuracy_meters') IS NULL ALTER TABLE [attendance_location_attempts] ADD [accuracy_meters] DECIMAL(8,2) NULL;
IF COL_LENGTH('attendance_location_attempts', 'acquired_at') IS NULL ALTER TABLE [attendance_location_attempts] ADD [acquired_at] DATETIME2 NULL;
IF COL_LENGTH('attendance_location_attempts', 'permission_precision') IS NULL ALTER TABLE [attendance_location_attempts] ADD [permission_precision] NVARCHAR(20) NULL;
IF COL_LENGTH('attendance_location_attempts', 'mocked') IS NULL ALTER TABLE [attendance_location_attempts] ADD [mocked] BIT NULL;
IF COL_LENGTH('attendance_location_attempts', 'location_source') IS NULL ALTER TABLE [attendance_location_attempts] ADD [location_source] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_location_attempts', 'acquisition_duration_ms') IS NULL ALTER TABLE [attendance_location_attempts] ADD [acquisition_duration_ms] INT NULL;
IF COL_LENGTH('attendance_location_attempts', 'validation_code') IS NULL ALTER TABLE [attendance_location_attempts] ADD [validation_code] NVARCHAR(60) NULL;
IF COL_LENGTH('attendance_location_attempts', 'policy_version') IS NULL ALTER TABLE [attendance_location_attempts] ADD [policy_version] INT NULL;

IF COL_LENGTH('attendance_exception_requests', 'accuracy_meters') IS NULL ALTER TABLE [attendance_exception_requests] ADD [accuracy_meters] DECIMAL(8,2) NULL;
IF COL_LENGTH('attendance_exception_requests', 'acquired_at') IS NULL ALTER TABLE [attendance_exception_requests] ADD [acquired_at] DATETIME2 NULL;
IF COL_LENGTH('attendance_exception_requests', 'permission_precision') IS NULL ALTER TABLE [attendance_exception_requests] ADD [permission_precision] NVARCHAR(20) NULL;
IF COL_LENGTH('attendance_exception_requests', 'mocked') IS NULL ALTER TABLE [attendance_exception_requests] ADD [mocked] BIT NULL;
IF COL_LENGTH('attendance_exception_requests', 'location_source') IS NULL ALTER TABLE [attendance_exception_requests] ADD [location_source] NVARCHAR(40) NULL;
IF COL_LENGTH('attendance_exception_requests', 'acquisition_duration_ms') IS NULL ALTER TABLE [attendance_exception_requests] ADD [acquisition_duration_ms] INT NULL;
IF COL_LENGTH('attendance_exception_requests', 'validation_code') IS NULL ALTER TABLE [attendance_exception_requests] ADD [validation_code] NVARCHAR(60) NULL;
IF COL_LENGTH('attendance_exception_requests', 'policy_version') IS NULL ALTER TABLE [attendance_exception_requests] ADD [policy_version] INT NULL;

IF OBJECT_ID(N'attendance_location_settings', N'U') IS NULL
BEGIN
  CREATE TABLE [attendance_location_settings] (
    [id] NVARCHAR(36) NOT NULL,
    [accuracy_validation_enabled] BIT NOT NULL CONSTRAINT [attendance_location_settings_accuracy_df] DEFAULT 0,
    [precise_location_required] BIT NOT NULL CONSTRAINT [attendance_location_settings_precise_df] DEFAULT 0,
    [max_accepted_accuracy_meters] INT NOT NULL CONSTRAINT [attendance_location_settings_max_accuracy_df] DEFAULT 50,
    [poor_accuracy_threshold_meters] INT NOT NULL CONSTRAINT [attendance_location_settings_poor_accuracy_df] DEFAULT 100,
    [acquisition_timeout_seconds] INT NOT NULL CONSTRAINT [attendance_location_settings_timeout_df] DEFAULT 30,
    [max_location_age_seconds] INT NOT NULL CONSTRAINT [attendance_location_settings_age_df] DEFAULT 30,
    [geofence_radius_meters] INT NOT NULL CONSTRAINT [attendance_location_settings_radius_df] DEFAULT 250,
    [site_verification_required] BIT NOT NULL CONSTRAINT [attendance_location_settings_site_df] DEFAULT 0,
    [boundary_uncertainty_policy] NVARCHAR(20) NOT NULL CONSTRAINT [attendance_location_settings_boundary_df] DEFAULT 'review',
    [exception_workflow_enabled] BIT NOT NULL CONSTRAINT [attendance_location_settings_exception_df] DEFAULT 1,
    [mock_location_policy] NVARCHAR(20) NOT NULL CONSTRAINT [attendance_location_settings_mock_df] DEFAULT 'review',
    [legacy_compatibility_policy] NVARCHAR(20) NOT NULL CONSTRAINT [attendance_location_settings_legacy_df] DEFAULT 'monitor',
    [minimum_supported_app_version] NVARCHAR(30) NULL,
    [policy_version] INT NOT NULL CONSTRAINT [attendance_location_settings_version_df] DEFAULT 1,
    [updated_by] NVARCHAR(36) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [attendance_location_settings_created_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL CONSTRAINT [attendance_location_settings_updated_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [attendance_location_settings_pkey] PRIMARY KEY ([id])
  );
END;

IF OBJECT_ID(N'attendance_location_setting_audits', N'U') IS NULL
BEGIN
  CREATE TABLE [attendance_location_setting_audits] (
    [id] NVARCHAR(36) NOT NULL,
    [actor_user_id] NVARCHAR(36) NULL,
    [actor_role] NVARCHAR(40) NULL,
    [previous_values] NVARCHAR(MAX) NULL,
    [updated_values] NVARCHAR(MAX) NOT NULL,
    [ip_address] NVARCHAR(100) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [attendance_location_setting_audits_created_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [attendance_location_setting_audits_pkey] PRIMARY KEY ([id])
  );
  CREATE INDEX [attendance_location_setting_audits_actor_created_idx] ON [attendance_location_setting_audits]([actor_user_id], [created_at]);
END;

IF NOT EXISTS (SELECT 1 FROM [attendance_location_settings] WHERE [id] = '00000000-0000-0000-0000-000000000001')
BEGIN
  INSERT INTO [attendance_location_settings] (
    [id], [accuracy_validation_enabled], [precise_location_required],
    [max_accepted_accuracy_meters], [poor_accuracy_threshold_meters],
    [acquisition_timeout_seconds], [max_location_age_seconds], [geofence_radius_meters],
    [site_verification_required], [boundary_uncertainty_policy], [exception_workflow_enabled],
    [mock_location_policy], [legacy_compatibility_policy], [policy_version]
  ) VALUES (
    '00000000-0000-0000-0000-000000000001', 0, 0,
    50, 100, 30, 30, 250, 0, 'review', 1, 'review', 'monitor', 1
  );
END;
