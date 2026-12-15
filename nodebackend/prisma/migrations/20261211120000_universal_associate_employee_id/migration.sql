SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH('guard_profiles', 'employee_number') IS NULL
    BEGIN
        EXEC sys.sp_executesql N'ALTER TABLE [dbo].[guard_profiles] ADD [employee_number] BIGINT NULL;';
    END;

    EXEC sys.sp_executesql N'
        DECLARE @existing_max BIGINT = ISNULL(
            (SELECT MAX([employee_number]) FROM [dbo].[guard_profiles]),
            0
        );

        ;WITH [ordered_profiles] AS (
            SELECT
                [id],
                @existing_max + ROW_NUMBER() OVER (ORDER BY [created_at] ASC, [id] ASC) AS [employee_number]
            FROM [dbo].[guard_profiles]
            WHERE [employee_number] IS NULL
        )
        UPDATE [profile]
        SET [employee_number] = [ordered].[employee_number]
        FROM [dbo].[guard_profiles] AS [profile]
        INNER JOIN [ordered_profiles] AS [ordered] ON [ordered].[id] = [profile].[id];';

    DECLARE @next_employee_number BIGINT;
    EXEC sys.sp_executesql
        N'SELECT @next = ISNULL(MAX([employee_number]), 0) + 1 FROM [dbo].[guard_profiles];',
        N'@next BIGINT OUTPUT',
        @next = @next_employee_number OUTPUT;

    IF OBJECT_ID('dbo.guard_profile_employee_number_seq', 'SO') IS NULL
    BEGIN
        DECLARE @create_sequence_sql NVARCHAR(MAX);
        SET @create_sequence_sql = CONCAT(
            N'CREATE SEQUENCE [dbo].[guard_profile_employee_number_seq] AS BIGINT START WITH ',
            @next_employee_number,
            N' INCREMENT BY 1 MINVALUE 1 NO CYCLE CACHE 50;'
        );

        EXEC sys.sp_executesql @create_sequence_sql;
    END;

    -- SQL Server blocks ALTER COLUMN while a default constraint depends on it.
    -- Drop a prior/partial-run constraint first, then recreate it after the
    -- backfilled column has been made NOT NULL.
    IF EXISTS (
        SELECT 1
        FROM sys.default_constraints
        WHERE [parent_object_id] = OBJECT_ID('guard_profiles')
          AND [name] = 'guard_profiles_employee_number_df'
    )
    BEGIN
        EXEC sys.sp_executesql N'ALTER TABLE [dbo].[guard_profiles] DROP CONSTRAINT [guard_profiles_employee_number_df];';
    END;

    EXEC sys.sp_executesql N'
        IF EXISTS (
            SELECT 1
            FROM [dbo].[guard_profiles]
            WHERE [employee_number] IS NULL OR [employee_number] < 1
        )
            THROW 51000, ''Associate employee number backfill did not complete.'', 1;';

    IF EXISTS (
        SELECT 1
        FROM sys.columns
        WHERE [object_id] = OBJECT_ID('guard_profiles')
          AND [name] = 'employee_number'
          AND [is_nullable] = 1
    )
    BEGIN
        -- MAX/WHERE during the backfill can create _WA_Sys auto statistics.
        -- SQL Server treats those as dependencies and refuses ALTER COLUMN.
        DECLARE @drop_auto_stats_sql NVARCHAR(MAX) = N'';
        SELECT @drop_auto_stats_sql = @drop_auto_stats_sql
            + N'DROP STATISTICS [dbo].[guard_profiles].' + QUOTENAME([stats].[name]) + N';'
        FROM sys.stats AS [stats]
        INNER JOIN sys.stats_columns AS [stats_column]
            ON [stats_column].[object_id] = [stats].[object_id]
           AND [stats_column].[stats_id] = [stats].[stats_id]
        INNER JOIN sys.columns AS [column]
            ON [column].[object_id] = [stats_column].[object_id]
           AND [column].[column_id] = [stats_column].[column_id]
        WHERE [stats].[object_id] = OBJECT_ID('guard_profiles')
          AND [column].[name] = 'employee_number'
          AND [stats].[auto_created] = 1;

        IF LEN(@drop_auto_stats_sql) > 0
            EXEC sys.sp_executesql @drop_auto_stats_sql;

        EXEC sys.sp_executesql N'
            ALTER TABLE [dbo].[guard_profiles]
            ALTER COLUMN [employee_number] BIGINT NOT NULL;';
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.default_constraints
        WHERE [parent_object_id] = OBJECT_ID('guard_profiles')
          AND [name] = 'guard_profiles_employee_number_df'
    )
    BEGIN
        EXEC sys.sp_executesql N'
            ALTER TABLE [dbo].[guard_profiles]
            ADD CONSTRAINT [guard_profiles_employee_number_df]
            DEFAULT (NEXT VALUE FOR [dbo].[guard_profile_employee_number_seq]) FOR [employee_number];';
    END;

    IF COL_LENGTH('guard_profiles', 'employee_id') IS NULL
    BEGIN
        EXEC sys.sp_executesql N'
            ALTER TABLE [dbo].[guard_profiles] ADD [employee_id] AS (
                CONVERT(NVARCHAR(30), N''GREMP'' +
                    CASE
                        WHEN [employee_number] < 1000
                            THEN RIGHT(N''000'' + CONVERT(NVARCHAR(20), [employee_number]), 3)
                        ELSE CONVERT(NVARCHAR(20), [employee_number])
                    END)
            ) PERSISTED;';
    END;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE [object_id] = OBJECT_ID('guard_profiles')
          AND [name] = 'guard_profiles_employee_number_unique'
    )
    BEGIN
        EXEC sys.sp_executesql N'
            CREATE UNIQUE INDEX [guard_profiles_employee_number_unique]
            ON [dbo].[guard_profiles]([employee_number]);';
    END;

    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes
        WHERE [object_id] = OBJECT_ID('guard_profiles')
          AND [name] = 'guard_profiles_employee_id_unique'
    )
    BEGIN
        EXEC sys.sp_executesql N'
            CREATE UNIQUE INDEX [guard_profiles_employee_id_unique]
            ON [dbo].[guard_profiles]([employee_id]);';
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
