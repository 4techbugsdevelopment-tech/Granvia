import { prisma } from '../src/prisma';

async function main() {
  const [duplicateApplications, duplicateActiveInterviews, columns, indexes] = await Promise.all([
    prisma.$queryRawUnsafe<Array<{ duplicate_groups: bigint }>>(`
      SELECT COUNT_BIG(*) AS duplicate_groups FROM (
        SELECT [job_id], [guard_user_id] FROM [dbo].[job_applications]
        GROUP BY [job_id], [guard_user_id] HAVING COUNT_BIG(*) > 1
      ) d`),
    prisma.$queryRawUnsafe<Array<{ duplicate_groups: bigint }>>(`
      SELECT COUNT_BIG(*) AS duplicate_groups FROM (
        SELECT [employer_user_id], [company_id], [guard_user_id], [job_id]
        FROM [dbo].[interview_requests]
        WHERE [employer_user_id] IS NOT NULL AND [company_id] IS NOT NULL
          AND LOWER([status]) IN (N'requested', N'pending', N'accepted', N'scheduled')
        GROUP BY [employer_user_id], [company_id], [guard_user_id], [job_id]
        HAVING COUNT_BIG(*) > 1
      ) d`),
    prisma.$queryRawUnsafe<Array<{ table_name: string; column_name: string }>>(`
      SELECT OBJECT_NAME([object_id]) AS table_name, [name] AS column_name
      FROM sys.columns
      WHERE ([object_id] = OBJECT_ID(N'dbo.job_posts') AND [name] = N'custom_payment_days')
         OR ([object_id] = OBJECT_ID(N'dbo.payroll_periods') AND [name] IN (N'payment_frequency', N'custom_duration_days'))
         OR ([object_id] = OBJECT_ID(N'dbo.interview_requests') AND [name] IN (N'scheduled_at', N'feedback', N'outcome', N'cancelled_at', N'completed_at'))
         OR ([object_id] = OBJECT_ID(N'dbo.payroll_results') AND [name] = N'regular_period_key')`),
    prisma.$queryRawUnsafe<Array<{ table_name: string; index_name: string; is_unique: boolean; filter_definition: string | null }>>(`
      SELECT OBJECT_NAME([object_id]) AS table_name, [name] AS index_name, [is_unique], [filter_definition]
      FROM sys.indexes
      WHERE [name] IN (N'job_applications_job_guard_unique', N'interview_requests_active_unique', N'payroll_results_regular_period_unique')`),
  ]);
  console.log(JSON.stringify({
    mode: 'read_only',
    duplicate_application_groups: Number(duplicateApplications[0]?.duplicate_groups ?? 0),
    duplicate_active_interview_groups: Number(duplicateActiveInterviews[0]?.duplicate_groups ?? 0),
    installed_columns: columns,
    installed_indexes: indexes,
    migration_required: columns.length < 9 || indexes.length < 3,
  }, null, 2));
}

main().finally(() => prisma.$disconnect());
