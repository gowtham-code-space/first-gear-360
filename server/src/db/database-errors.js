const unavailablePrismaCodes = new Set(['P1001', 'P1002', 'P1017', 'P2024']);
const unavailableDriverCodes = new Set([2002, 2003, 2006, 2013, 45028]);

export function isDatabaseUnavailable(error) {
  const driverCode = error?.meta?.driverAdapterError?.cause?.originalCode ?? error?.meta?.code;
  return unavailablePrismaCodes.has(error?.code) || unavailableDriverCodes.has(Number(driverCode));
}
