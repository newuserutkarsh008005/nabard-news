// Asia/Kolkata uses UTC+05:30 throughout the supported modern reporting period.
export function istRange(from, to) {
  if (!from && !to) return undefined
  const range = {}
  if (from) range.gte = new Date(from + 'T00:00:00+05:30')
  if (to) {
    range.lt = new Date(to + 'T00:00:00+05:30')
    range.lt.setUTCDate(range.lt.getUTCDate() + 1)
  }
  return range
}
