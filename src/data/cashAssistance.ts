export type Assistance = {
  id: string
  farmerId: string
  cents: number
  date: string
  time?: string
}

const storageKey = 'agriledger.preview.cash-assistance.v1'
const farmerIds = [2, 1, 3, 4, 5, 6, 7, 8, 9]
const samples: Assistance[] = [1000, 500, 1200, 750, 2000, 500, 600, 1000, 1450].map((amount, index) => ({
  id: `sample-assistance-${index + 1}`,
  farmerId: `sample-${farmerIds[index]}`,
  cents: amount * 100,
  date: `2026-11-${23 - index}`,
}))

function loadRecorded(): Assistance[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter(record =>
      record && typeof record.id === 'string' && typeof record.farmerId === 'string' &&
      Number.isSafeInteger(record.cents) && record.cents > 0 &&
      typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
      Number.isFinite(Date.parse(record.date)) &&
      typeof record.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(record.time)
    ) : []
  } catch {
    return []
  }
}

export function loadAssistance() {
  return [...loadRecorded(), ...samples].sort((a, b) =>
    (b.date + (b.time ?? '')).localeCompare(a.date + (a.time ?? '')))
}

export function recordAssistance(fields: Omit<Assistance, 'id'>): Assistance {
  const record = { ...fields, id: crypto.randomUUID() }
  sessionStorage.setItem(storageKey, JSON.stringify([record, ...loadRecorded()]))
  return record
}

export function localRelease() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

export function assistanceDate(date: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(date))
}
