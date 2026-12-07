ALTER TABLE [users] ADD [is_review_account] BIT NOT NULL CONSTRAINT [users_is_review_account_df] DEFAULT 0;
ALTER TABLE [users] ADD [review_data_scope] NVARCHAR(50) NULL;
ALTER TABLE [users] ADD [review_revoked_at] DATETIME2 NULL;

CREATE INDEX [users_is_review_account_role_idx] ON [users]([is_review_account], [role]);

CREATE TABLE [review_account_audits] (
    [id] NVARCHAR(36) NOT NULL,
    [user_id] NVARCHAR(36) NOT NULL,
    [action] NVARCHAR(80) NOT NULL,
    [method] NVARCHAR(10) NULL,
    [request_path] NVARCHAR(500) NULL,
    [status_code] INT NULL,
    [ip_address] NVARCHAR(100) NULL,
    [details] NVARCHAR(MAX) NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [review_account_audits_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [review_account_audits_pkey] PRIMARY KEY CLUSTERED ([id])
);

CREATE INDEX [review_account_audits_user_id_created_at_idx] ON [review_account_audits]([user_id], [created_at]);
CREATE INDEX [review_account_audits_action_created_at_idx] ON [review_account_audits]([action], [created_at]);

ALTER TABLE [review_account_audits]
ADD CONSTRAINT [review_account_audits_user_id_fkey]
FOREIGN KEY ([user_id]) REFERENCES [users]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;
