import Papa from 'papaparse'
import { readSheet } from 'read-excel-file/browser'
import { loadFarmers, loadRegistrations, registrationKey, type Registration } from './farmers'
import { displayInventoryDate, loadInventory, loadSaleReceipts, writeInventoryState, type InventoryProduct } from './inventory'

export const importTypes = ['Farmer records', 'Product records'] as const
export type ImportType = typeof importTypes[number]
type Cell = string | number | boolean | Date | null
type ImportRow<T> = { number: number; name: string; issue?: string; record?: T }
type Batch =
  | { type: 'Farmer records'; rows: ImportRow<Registration>[] }
  | { type: 'Product records'; rows: ImportRow<InventoryProduct>[] }

type ImportEntry = { id: string; date: string; file: string; imported: number }
const historyKey = 'agriledger.staff.import-history'
const samples = [
  [23, 'farmers.xlsx', 9], [20, 'products.csv', 9], [18, 'farmers.csv', 3],
  [15, 'stock-list.csv', 6], [12, 'seed-stock.xlsx', 4], [9, 'growers.csv', 5],
  [6, 'seedlings.xlsx', 3], [3, 'members.csv', 4], [1, 'inputs.csv', 8],
] as const

function loadSavedHistory(): ImportEntry[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(historyKey) ?? '[]')
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

export function loadImportHistory(): ImportEntry[] {
  return [...loadSavedHistory(), ...samples.map(([day, file, imported]) => ({
    id: String(day), date: `2026-11-${String(day).padStart(2, '0')}`, file, imported,
  }))]
}

const csvHeaders = {
  'Farmer records': ['name', 'contact', 'address'],
  'Product records': ['name', 'code', 'unit', 'onhand', 'threshold', 'unitprice'],
} as const

export const importFields = {
  'Farmer records': 'Name, Contact, Address',
  'Product records': 'Name, Code, Unit, On hand, Threshold, Unit price, Expiry (optional, YYYY-MM-DD)',
}

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
const phoneKey = (value: string) => value.replace(/[\s()+-]/g, '').replace(/^63(?=9\d{9}$)/, '0')
const headerKey = (value: Cell) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export async function readImportFile(file: File): Promise<Cell[][]> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Choose a file under 5 MB.')
  if (/\.xlsx$/i.test(file.name)) return readSheet(file, 1)
  if (!/\.csv$/i.test(file.name)) throw new Error('Choose a CSV or Excel (.xlsx) file.')
  const parsed = Papa.parse<string[]>(await file.text(), { delimiter: ',' })
  if (parsed.errors.length) throw new Error('The CSV could not be read. Check that quoted fields are closed.')
  return parsed.data
}

export function validateImport(type: ImportType, sheet: Cell[][]): Batch {
  if (sheet.length > 2001) throw new Error('Import up to 2,000 rows at a time.')
  const headers = sheet[0]?.map(headerKey) ?? []
  const aliases: Record<string, string> = {
    fullname: 'name', farmername: 'name', productname: 'name', contactnumber: 'contact',
    phonenumber: 'contact', productcode: 'code', lowstockthreshold: 'threshold', expirydate: 'expiry',
  }
  const columns = headers.map(header => aliases[header] ?? header)
  if (csvHeaders[type].some(header => columns.filter(value => value === header).length !== 1)) {
    throw new Error('The first row must contain each required column once.')
  }
  const source = sheet.slice(1).map((cells, index) => ({ cells, number: index + 2 }))
    .filter(({ cells }) => cells.some(cell => String(cell ?? '').trim()))
  if (!source.length) throw new Error('The file contains no records.')
  const cell = (cells: Cell[], field: string) => cells[columns.indexOf(field)]
  const field = (cells: Cell[], name: string) => String(cell(cells, name) ?? '').trim()

  if (type === 'Farmer records') {
    const farmers = loadFarmers()
    const names = new Set(farmers.map(item => normalize(item.name)))
    const contacts = new Set(farmers.map(item => phoneKey(item.contact)))
    return { type, rows: source.map(({ cells, number }) => {
      const name = field(cells, 'name')
      const rawContact = field(cells, 'contact')
      const normalizedContact = phoneKey(rawContact)
      const contact = /^9\d{9}$/.test(normalizedContact) ? `0${normalizedContact}` : rawContact
      const address = field(cells, 'address')
      const row = { number, name: name || 'Unnamed item' }
      if (!name) return { ...row, issue: 'Missing name' }
      if (!/^\d{7,15}$/.test(phoneKey(contact)) || !address) return { ...row, issue: 'Valid contact and address required' }
      if (names.has(normalize(name)) || contacts.has(phoneKey(contact))) return { ...row, issue: 'Possible duplicate' }
      names.add(normalize(name))
      contacts.add(phoneKey(contact))
      return { ...row, record: { name, contact, address } }
    }) }
  }

  const products = loadInventory()
  const names = new Set(products.map(item => normalize(item.name)))
  const codes = new Set(products.map(item => normalize(item.code)))
  return { type, rows: source.map(({ cells, number }) => {
    const name = field(cells, 'name')
    const code = field(cells, 'code')
    const unit = field(cells, 'unit')
    const quantity = field(cells, 'onhand')
    const minimum = field(cells, 'threshold')
    const price = field(cells, 'unitprice')
    const onHand = Number(quantity)
    const threshold = Number(minimum)
    const unitPrice = Number(price)
    const expiryCell = cell(cells, 'expiry')
    const expiry = expiryCell instanceof Date ? expiryCell.toISOString().slice(0, 10) : field(cells, 'expiry')
    const expiryTime = Date.parse(expiry)
    const row = { number, name: name || 'Unnamed item' }
    if (!name) return { ...row, issue: 'Missing name' }
    if (!code || !unit) return { ...row, issue: 'Missing code or unit' }
    if (![quantity, minimum].every(value => /^\d+$/.test(value)) || ![onHand, threshold].every(Number.isSafeInteger) ||
      !/^\d+(\.\d{1,2})?$/.test(price) || !Number.isSafeInteger(Math.round(unitPrice * 100))) {
      return { ...row, issue: 'Invalid stock, threshold, or unit price' }
    }
    if (expiry && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || !Number.isFinite(expiryTime) ||
      new Date(expiryTime).toISOString().slice(0, 10) !== expiry)) return { ...row, issue: 'Invalid expiry date' }
    if (names.has(normalize(name)) || codes.has(normalize(code))) return { ...row, issue: 'Possible duplicate' }
    names.add(normalize(name))
    codes.add(normalize(code))
    return { ...row, record: { code, name, unit, onHand, threshold, unitPrice, expiry: expiry ? displayInventoryDate(expiry) : '' } }
  }) }
}

export function saveImport(batch: Batch, file: string) {
  const imported = batch.rows.filter(row => row.record).length
  if (!imported) throw new Error('There are no valid rows to import.')
  const previous = sessionStorage.getItem(historyKey)
  const date = new Date().toLocaleDateString('sv-SE')
  const entry = { id: crypto.randomUUID(), date, file, imported }
  sessionStorage.setItem(historyKey, JSON.stringify([entry, ...loadSavedHistory()]))
  try {
    if (batch.type === 'Farmer records') {
      const farmers = batch.rows.flatMap(row => row.record ? [{ id: crypto.randomUUID(), ...row.record }] : [])
      sessionStorage.setItem(registrationKey, JSON.stringify([...farmers, ...loadRegistrations()]))
    } else {
      const products = batch.rows.flatMap(row => row.record ? [{ id: crypto.randomUUID(), ...row.record }] : [])
      writeInventoryState([...products, ...loadInventory()], loadSaleReceipts())
    }
  } catch (error) {
    if (previous === null) sessionStorage.removeItem(historyKey)
    else sessionStorage.setItem(historyKey, previous)
    throw error
  }
  return { imported, skipped: batch.rows.length - imported }
}
