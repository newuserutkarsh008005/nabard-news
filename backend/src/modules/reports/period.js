function dateKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}
const shift = (key, days) => {
  const date = new Date(`${key}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
const weekday = key => new Date(`${key}T00:00:00Z`).getUTCDay()

export function reportPeriod(type, at = new Date()) {
  const today = dateKey(at)
  if (type === 'DAILY') return { type, periodStart: shift(today, -1), periodEnd: shift(today, -1) }
  if (type !== 'WEEKLY') throw new TypeError('Invalid report type')
  const currentMonday = shift(today, -((weekday(today) + 6) % 7))
  return { type, periodStart: shift(currentMonday, -7), periodEnd: shift(currentMonday, -1) }
}
