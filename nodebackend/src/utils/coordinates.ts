/** Validates a single latitude or longitude value, rejecting null, zero, NaN, and out-of-range coordinates. */
export function validCoordinate(value: unknown, min: number, max: number): boolean {
  if (value == null || value === '') return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= min && numeric <= max && numeric !== 0;
}

/** Validates a latitude/longitude pair as usable non-zero coordinates. */
export function hasValidCoordinates(latitude: unknown, longitude: unknown): boolean {
  return validCoordinate(latitude, -90, 90) && validCoordinate(longitude, -180, 180);
}
