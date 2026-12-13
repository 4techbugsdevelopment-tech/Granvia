export function formatAssociateEmployeeId(value: bigint | number | string): string {
  const normalized = BigInt(value);
  if (normalized <= 0n) throw new Error('Associate employee ID sequence must be positive.');
  return `GREMP${normalized.toString().padStart(3, '0')}`;
}
