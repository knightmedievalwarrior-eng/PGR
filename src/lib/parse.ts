import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import type { FileScan, ParsedFile, RawRow, ScanConfidence } from './types'

export function detectPlatform(headers: string[], fileName: string): string {
  const lower = fileName.toLowerCase()
  const joined = headers.join(' ').toLowerCase()
  if (lower.includes('shopee') || joined.includes('shopee')) return 'Shopee'
  if (lower.includes('tiktok') || joined.includes('tiktok')) return 'TikTok Shop'
  if (lower.includes('lazada') || joined.includes('lazada')) return 'Lazada'
  if (joined.includes('หมายเลขคำสั่งซื้อ') || joined.includes('ค่าคอมมิชชั่น')) return 'Shopee (?)'
  return 'ไม่ทราบแพลตฟอร์ม'
}

// Scan a raw matrix (from CSV or one XLSX sheet) to find header row, data extent and column issues.
export function scanMatrix(matrix: unknown[][]): {
  headerIdx: number
  confidence: ScanConfidence
  emptySkippedRows: number
  dataRowCount: number
  duplicateColumns: string[]
  suspiciousColumns: Array<{ column: string; issues: string[] }>
  warnings: string[]
} {
  const nonEmpty = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''))
  const emptySkippedRows = matrix.length - nonEmpty.length

  // Candidate header row: first row where most non-empty cells look like column labels
  // (text without digits, short-ish, and the following row looks like data).
  let headerIdx = -1
  for (let i = 0; i < Math.min(nonEmpty.length, 20); i++) {
    const row = nonEmpty[i]
    const cells = row.map((c) => String(c ?? '').trim())
    const nonEmptyCells = cells.filter(Boolean)
    if (nonEmptyCells.length < 3) continue
    const labelLike = nonEmptyCells.filter((c) => /^[^\d]+$/.test(c) && c.length <= 60).length
    const mostlyLabels = labelLike / nonEmptyCells.length >= 0.7
    const nextRow = nonEmpty[i + 1]
    const nextLooksLikeData = nextRow
      ? nextRow.some((c) => /\d/.test(String(c ?? ''))) || nextRow.some((c) => String(c ?? '').trim() === '')
      : false
    if (mostlyLabels && (nextLooksLikeData || nonEmpty.length === i + 1)) {
      headerIdx = i
      break
    }
  }
  if (headerIdx < 0) headerIdx = 0
  const headerConfidence: ScanConfidence =
    headerIdx === 0 ? (nonEmpty.length > 1 && looksLikeHeader(nonEmpty[0]) ? 'high' : 'medium') : 'medium'

  const rawHeaders = nonEmpty[headerIdx].map((h, i) => {
    const t = String(h ?? '').trim()
    return t || `คอลัมน์ ${i + 1}`
  })
  const seen = new Map<string, number>()
  const uniqueHeaders = rawHeaders.map((h) => {
    const n = (seen.get(h) ?? 0) + 1
    seen.set(h, n)
    return n > 1 ? `${h} (${n})` : h
  })
  const duplicateColumns = rawHeaders.filter((h, i) => rawHeaders.indexOf(h) !== i)

  const dataRows = nonEmpty.slice(headerIdx + 1)
  const suspiciousColumns: Array<{ column: string; issues: string[] }> = []
  const warnings: string[] = []

  uniqueHeaders.forEach((name, colIdx) => {
    const values = dataRows.slice(0, 500).map((r) => String(r[colIdx] ?? '').trim())
    const nonEmptyValues = values.filter(Boolean)
    const issues: string[] = []
    const numericLike = nonEmptyValues.filter((v) => /^[฿$€,\s().\-+\d]+$/.test(v) && /\d/.test(v))
    const dateLike = nonEmptyValues.filter((v) => /^\d{1,4}[/\-.]\d{1,2}([/\-.]\d{1,4})?$/.test(v) || /^\d{2}\/\d{2}\/\d{4}$/.test(v))
    if (numericLike.length > nonEmptyValues.length * 0.8 && nonEmptyValues.length > 0) {
      if (numericLike.some((v) => /[()]/.test(v))) issues.push('มีตัวเลขแบบวงเล็บลบ')
      if (numericLike.some((v) => /[฿$€]/.test(v))) issues.push('มีสัญลักษณ์สกุลเงิน')
      if (numericLike.some((v) => /,/.test(v))) issues.push('มีตัวเลขมี comma')
    }
    if (dateLike.length > nonEmptyValues.length * 0.8 && nonEmptyValues.length > 0) {
      const formats = new Set(
        dateLike.map((v) => v.replace(/\d/g, '#')),
      )
      if (formats.size > 1) issues.push('รูปแบบวันที่หลายแบบในคอลัมน์เดียว')
      warnings.push(`คอลัมน์ "${name}" มีลักษณะเป็นวันที่ — ตรวจรูปแบบ วัน/เดือน/ปี ก่อนใช้`)
    }
    if (/id|รหัส|เลขที่|หมายเลข/i.test(name) && nonEmptyValues.length > 0) {
      const leadingZero = nonEmptyValues.filter((v) => /^0\d+$/.test(v)).length
      if (leadingZero > 0) {
        issues.push(`มี ID นำหน้าด้วยศูนย์ ${leadingZero} ค่า — ต้องอ่านเป็นข้อความ ไม่ใช่ตัวเลข`)
        warnings.push(`คอลัมน์ "${name}" มี ID ขึ้นต้นด้วยศูนย์ — ถ้าไฟล์ Excel แปลงเป็นตัวเลข ID อาจเพี้ยน`)
      }
    }
    if (issues.length > 0) suspiciousColumns.push({ column: name, issues })
  })

  return {
    headerIdx,
    confidence: headerConfidence,
    emptySkippedRows,
    dataRowCount: dataRows.length,
    duplicateColumns,
    suspiciousColumns,
    warnings: [...new Set(warnings)],
  }
}

function looksLikeHeader(row: unknown[]): boolean {
  const cells = row.map((c) => String(c ?? '').trim()).filter(Boolean)
  if (cells.length < 3) return false
  const labelLike = cells.filter((c) => /^[^\d]+$/.test(c) && c.length <= 60).length
  return labelLike / cells.length >= 0.7
}

function buildRows(matrix: unknown[][], headerIdx: number): { headers: string[]; rows: RawRow[] } {
  const nonEmpty = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''))
  if (nonEmpty.length === 0) return { headers: [], rows: [] }
  const rawHeaders = nonEmpty[headerIdx].map((h, i) => {
    const t = String(h ?? '').trim()
    return t || `คอลัมน์ ${i + 1}`
  })
  const seen = new Map<string, number>()
  const uniqueHeaders = rawHeaders.map((h) => {
    const n = (seen.get(h) ?? 0) + 1
    seen.set(h, n)
    return n > 1 ? `${h} (${n})` : h
  })
  const rows: RawRow[] = nonEmpty.slice(headerIdx + 1).map((r) => {
    const row: RawRow = {}
    uniqueHeaders.forEach((h, i) => {
      row[h] = r[i] ?? ''
    })
    return row
  })
  return { headers: uniqueHeaders, rows }
}

// Parse CSV into a raw matrix (no header assumption)
async function parseCsvMatrix(file: File): Promise<unknown[][]> {
  const text = await file.text()
  const result = Papa.parse<string[]>(text, { skipEmptyLines: false })
  return (result.data as unknown[][]).filter((r) => Array.isArray(r))
  // Empty rows are kept so the scan can report them; they are skipped later.
}

export async function parseSheets(
  file: File,
): Promise<{ sheetNames: string[]; matrices: Record<string, unknown[][]> }> {
  if (isXlsxName(file.name)) {
    const buffer = await file.arrayBuffer()
    const wb = XLSX.read(buffer, { type: 'array' })
    const matrices: Record<string, unknown[][]> = {}
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name]
      matrices[name] = sheet ? (XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: true })) : []
    }
    return { sheetNames: wb.SheetNames, matrices }
  }
  return { sheetNames: ['CSV'], matrices: { CSV: await parseCsvMatrix(file) } }
}

export function isXlsxName(name: string): boolean {
  return name.toLowerCase().endsWith('.xlsx') || name.toLowerCase().endsWith('.xls')
}

// Suggest the sheet most likely to hold the data table: most data rows.
export function suggestSheet(sheetNames: string[], matrices: Record<string, unknown[][]>): string {
  let best = sheetNames[0] ?? ''
  let bestRows = -1
  for (const name of sheetNames) {
    const rows = matrices[name]?.length ?? 0
    if (rows > bestRows) {
      best = name
      bestRows = rows
    }
  }
  return best
}

export async function parseFile(
  file: File,
  onProgress?: (pct: number) => void,
  sheetName?: string,
): Promise<ParsedFile> {
  onProgress?.(10)
  await new Promise((r) => setTimeout(r, 0))
  const { sheetNames, matrices } = await parseSheets(file)
  onProgress?.(50)
  const chosen = sheetName ?? suggestSheet(sheetNames, matrices)
  const matrix = matrices[chosen] ?? []
  const scanResult = scanMatrix(matrix)
  const { headers, rows } = buildRows(matrix, scanResult.headerIdx)
  onProgress?.(90)
  await new Promise((r) => setTimeout(r, 0))
  const scan: FileScan = {
    sheetCount: sheetNames.length,
    rowsPerSheet: Object.fromEntries(sheetNames.map((n) => [n, matrices[n]?.length ?? 0])),
    headerRowNumber: scanResult.headerIdx + 1,
    headerConfidence: scanResult.confidence,
    emptySkippedRows: scanResult.emptySkippedRows,
    dataRowCount: scanResult.dataRowCount,
    duplicateColumns: scanResult.duplicateColumns,
    suspiciousColumns: scanResult.suspiciousColumns,
    warnings: scanResult.warnings,
  }
  const parsed: ParsedFile = {
    headers,
    rows,
    fileName: file.name,
    detectedPlatform: detectPlatform(headers, file.name),
    sheetName: chosen,
    sheetNames,
    scan,
  }
  onProgress?.(100)
  return parsed
}

export async function reparseWithSheet(
  file: File,
  sheetName: string,
): Promise<ParsedFile> {
  return parseFile(file, undefined, sheetName)
}

export function cleanCurrency(value: unknown): number {
  if (value === null || value === undefined) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  let s = String(value).trim()
  if (!s) return 0
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (/^-/.test(s)) {
    negative = true
  }
  s = s.replace(/[฿$,\s]/g, '')
  const n = parseFloat(s)
  if (!Number.isFinite(n)) return 0
  return negative ? -Math.abs(n) : n
}

export function normalizeId(value: unknown): string {
  if (value === null || value === undefined) return ''
  let s = String(value).trim()
  // Strip Excel text-format artifacts like ="..." or ='...'
  s = s.replace(/^[=']*/, '').replace(/"+$/, '').trim()
  // Avoid scientific notation / float artifacts on long order IDs
  if (/^\d+(\.0+)?$/.test(s)) {
    s = s.split('.')[0]
  }
  return s
}
