import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import type { ParsedFile, RawRow } from './types'

const MAX_CHUNK_ROWS = 5000

export function detectPlatform(headers: string[], fileName: string): string {
  const lower = fileName.toLowerCase()
  const joined = headers.join(' ').toLowerCase()
  if (lower.includes('shopee') || joined.includes('shopee')) return 'Shopee'
  if (lower.includes('tiktok') || joined.includes('tiktok')) return 'TikTok Shop'
  if (lower.includes('lazada') || joined.includes('lazada')) return 'Lazada'
  if (joined.includes('หมายเลขคำสั่งซื้อ') || joined.includes('ค่าคอมมิชชั่น')) return 'Shopee (?)'
  return 'ไม่ทราบแพลตฟอร์ม'
}

async function parseCsvFile(file: File): Promise<ParsedFile> {
  const text = await file.text()
  const result = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
  })
  const matrix = (result.data as string[][]).filter(
    (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''),
  )
  if (matrix.length === 0) {
    return { headers: [], rows: [], fileName: file.name, detectedPlatform: 'ไม่ทราบแพลตฟอร์ม' }
  }
  // Find header row: first row with >= 3 non-empty distinct cells
  let headerIdx = matrix.findIndex(
    (r) => new Set(r.map((c) => String(c ?? '').trim()).filter(Boolean)).size >= 3,
  )
  if (headerIdx < 0) headerIdx = 0
  const headers = matrix[headerIdx].map((h, i) => {
    const t = String(h ?? '').trim()
    return t || `คอลัมน์ ${i + 1}`
  })
  const seen = new Map<string, number>()
  const uniqueHeaders = headers.map((h) => {
    const n = (seen.get(h) ?? 0) + 1
    seen.set(h, n)
    return n > 1 ? `${h} (${n})` : h
  })
  const rows: RawRow[] = matrix.slice(headerIdx + 1).map((r) => {
    const row: RawRow = {}
    uniqueHeaders.forEach((h, i) => {
      row[h] = r[i] ?? ''
    })
    return row
  })
  return {
    headers: uniqueHeaders,
    rows,
    fileName: file.name,
    detectedPlatform: detectPlatform(uniqueHeaders, file.name),
  }
}

async function parseXlsxFile(file: File): Promise<ParsedFile> {
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) {
    return { headers: [], rows: [], fileName: file.name, detectedPlatform: 'ไม่ทราบแพลตฟอร์ม' }
  }
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  })
  const nonEmpty = matrix.filter((r) =>
    r.some((c) => String(c ?? '').trim() !== ''),
  )
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [], fileName: file.name, detectedPlatform: 'ไม่ทราบแพลตฟอร์ม' }
  }
  let headerIdx = nonEmpty.findIndex(
    (r) =>
      new Set(r.map((c) => String(c ?? '').trim()).filter(Boolean)).size >= 3,
  )
  if (headerIdx < 0) headerIdx = 0
  const headers = nonEmpty[headerIdx].map((h, i) => {
    const t = String(h ?? '').trim()
    return t || `คอลัมน์ ${i + 1}`
  })
  const seen = new Map<string, number>()
  const uniqueHeaders = headers.map((h) => {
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
  return {
    headers: uniqueHeaders,
    rows,
    fileName: file.name,
    detectedPlatform: detectPlatform(uniqueHeaders, file.name),
  }
}

export async function parseFile(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ParsedFile> {
  onProgress?.(10)
  const isXlsx =
    file.name.toLowerCase().endsWith('.xlsx') ||
    file.name.toLowerCase().endsWith('.xls')
  // Yield to the browser so the UI stays responsive on large files
  await new Promise((r) => setTimeout(r, 0))
  onProgress?.(30)
  const parsed = isXlsx ? await parseXlsxFile(file) : await parseCsvFile(file)
  onProgress?.(80)
  // Chunked scan to keep large files from blocking (touch rows in batches)
  for (let i = 0; i < parsed.rows.length; i += MAX_CHUNK_ROWS) {
    void parsed.rows[i]
    await new Promise((r) => setTimeout(r, 0))
    onProgress?.(80 + Math.min(20, ((i + MAX_CHUNK_ROWS) / Math.max(1, parsed.rows.length)) * 20))
  }
  onProgress?.(100)
  return parsed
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
