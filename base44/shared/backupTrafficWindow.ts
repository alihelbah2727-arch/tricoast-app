/** Toronto-local 02:00–07:00; Intl handles daylight saving. */
export function inBackupReadWindow(now = new Date()): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto', hour: '2-digit', hourCycle: 'h23',
  }).format(now));
  return hour >= 2 && hour < 7;
}
