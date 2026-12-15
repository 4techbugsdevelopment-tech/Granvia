import 'dotenv/config';
import { prisma } from '../src/prisma';

type CountRow = { value: string };
const numeric = (value: bigint | number | string | null | undefined) => value == null ? null : Number(value);

async function main() {
  const [profileCount] = await prisma.$queryRaw<CountRow[]>`
    SELECT CONVERT(NVARCHAR(30), COUNT(*)) AS [value] FROM [guard_profiles]
  `;
  const [columns] = await prisma.$queryRaw<CountRow[]>`
    SELECT CONVERT(NVARCHAR(30), COUNT(*)) AS [value]
    FROM sys.columns
    WHERE [object_id] = OBJECT_ID('guard_profiles') AND [name] IN ('employee_number', 'employee_id')
  `;
  const [sequence] = await prisma.$queryRaw<CountRow[]>`
    SELECT CONVERT(NVARCHAR(30), COUNT(*)) AS [value]
    FROM sys.sequences
    WHERE [object_id] = OBJECT_ID('dbo.guard_profile_employee_number_seq')
  `;
  const hasColumns = numeric(columns?.value) === 2;
  const hasSequence = numeric(sequence?.value) === 1;

  if (!hasColumns || !hasSequence) {
    console.info(JSON.stringify({
      mode: 'read_only',
      status: 'migration_required',
      associate_profiles: numeric(profileCount?.value),
      employee_identity_columns: hasColumns,
      employee_number_sequence: hasSequence,
      mutations_performed: false,
    }, null, 2));
    return;
  }

  const [quality] = await prisma.$queryRaw<Array<{
    profiles: bigint | number | string;
    missing_ids: bigint | number | string;
    invalid_format: bigint | number | string;
    distinct_ids: bigint | number | string;
    distinct_numbers: bigint | number | string;
    max_number: bigint | number | string | null;
  }>>`
    SELECT
      CONVERT(NVARCHAR(30), COUNT(*)) AS [profiles],
      CONVERT(NVARCHAR(30), SUM(CASE WHEN [employee_id] IS NULL OR LTRIM(RTRIM([employee_id])) = '' THEN 1 ELSE 0 END)) AS [missing_ids],
      CONVERT(NVARCHAR(30), SUM(CASE WHEN [employee_id] IS NOT NULL AND [employee_id] NOT LIKE 'GREMP[0-9][0-9][0-9]%' THEN 1 ELSE 0 END)) AS [invalid_format],
      CONVERT(NVARCHAR(30), COUNT(DISTINCT [employee_id])) AS [distinct_ids],
      CONVERT(NVARCHAR(30), COUNT(DISTINCT [employee_number])) AS [distinct_numbers],
      CONVERT(NVARCHAR(30), MAX([employee_number])) AS [max_number]
    FROM [guard_profiles]
  `;
  const indexes = await prisma.$queryRaw<Array<{ name: string; is_unique: number }>>`
    SELECT [name], CONVERT(INT, [is_unique]) AS [is_unique]
    FROM sys.indexes
    WHERE [object_id] = OBJECT_ID('guard_profiles')
      AND [name] IN ('guard_profiles_employee_number_unique', 'guard_profiles_employee_id_unique')
  `;
  const sequenceState = await prisma.$queryRaw<Array<{ current_value: string | null; start_value: string }>>`
    SELECT CONVERT(NVARCHAR(30), [current_value]) AS [current_value], CONVERT(NVARCHAR(30), [start_value]) AS [start_value]
    FROM sys.sequences
    WHERE [object_id] = OBJECT_ID('dbo.guard_profile_employee_number_seq')
  `;

  const profiles = numeric(quality?.profiles) ?? 0;
  const distinctIds = numeric(quality?.distinct_ids) ?? 0;
  const missingIds = numeric(quality?.missing_ids) ?? 0;
  const invalidFormat = numeric(quality?.invalid_format) ?? 0;
  const distinctNumbers = numeric(quality?.distinct_numbers) ?? 0;
  const maxNumber = numeric(quality?.max_number) ?? 0;
  const uniqueIndexes = indexes.length === 2 && indexes.every(index => Boolean(index.is_unique));
  const sequenceValue = numeric(sequenceState[0]?.current_value ?? sequenceState[0]?.start_value);
  const valid = profiles === distinctIds && profiles === distinctNumbers && missingIds === 0 && invalidFormat === 0 && uniqueIndexes && sequenceValue !== null && sequenceValue >= maxNumber;

  console.info(JSON.stringify({
    mode: 'read_only',
    status: valid ? 'valid' : 'invalid',
    associate_profiles: profiles,
    distinct_employee_ids: distinctIds,
    missing_employee_ids: missingIds,
    invalid_employee_id_format: invalidFormat,
    distinct_employee_numbers: distinctNumbers,
    unique_indexes: uniqueIndexes,
    sequence_value: sequenceValue,
    mutations_performed: false,
  }, null, 2));
  if (!valid) process.exitCode = 1;
}

main()
  .catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
