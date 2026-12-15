-- Restore the filtered unique attendance-payment index when an older live
-- database ledger says the original migration ran but the physical index is
-- absent. Never delete or merge duplicate business rows automatically.

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE [object_id] = OBJECT_ID(N'dbo.payments')
      AND [name] = N'payments_attendance_id_unique'
)
BEGIN
    IF EXISTS (
        SELECT [attendance_id]
        FROM [dbo].[payments]
        WHERE [attendance_id] IS NOT NULL
        GROUP BY [attendance_id]
        HAVING COUNT(*) > 1
    )
        THROW 51000, 'Duplicate payment attendance IDs exist. Reconcile them manually before restoring payments_attendance_id_unique.', 1;

    CREATE UNIQUE INDEX [payments_attendance_id_unique]
        ON [dbo].[payments]([attendance_id])
        WHERE [attendance_id] IS NOT NULL;
END;
