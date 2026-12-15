import { prisma } from '../src/prisma';

async function main() {
  const duplicates = await prisma.$queryRawUnsafe<Array<{ duplicate_groups: number }>>(`
    SELECT COUNT(*) AS duplicate_groups
    FROM (
      SELECT attendance_id
      FROM dbo.payments
      WHERE attendance_id IS NOT NULL
      GROUP BY attendance_id
      HAVING COUNT(*) > 1
    ) duplicate_attendance_ids
  `);
  const rows = await prisma.$queryRawUnsafe<Array<{
    name: string;
    is_unique: boolean;
    has_filter: boolean;
    filter_definition: string | null;
    column_name: string;
  }>>(`
    SELECT i.name, i.is_unique, i.has_filter, i.filter_definition, c.name AS column_name
    FROM sys.indexes i
    JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE i.object_id = OBJECT_ID(N'dbo.payments') AND c.name = N'attendance_id'
    ORDER BY i.name
  `);
  const duplicateGroups = Number(duplicates[0]?.duplicate_groups ?? 0);
  const valid = duplicateGroups === 0 && rows.some(row => row.name === 'payments_attendance_id_unique' && Boolean(row.is_unique) && Boolean(row.has_filter));
  process.stdout.write(`${JSON.stringify({ mode: 'read_only', duplicate_groups: duplicateGroups, indexes: rows, status: valid ? 'valid' : 'migration_required' }, null, 2)}\n`);
  if (duplicateGroups > 0) process.exitCode = 1;
}

main()
  .catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
