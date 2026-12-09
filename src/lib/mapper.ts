import type {
  CleanIncomeRow,
  CleanOrderRow,
  FieldMapping,
  MapConfidence,
  MappedField,
  ParsedFile,
  RawRow,
  SourceRef,
} from './types'
import { normalizeId } from './parse'

export interface FieldDef {
  field: MappedField
  label: string
  hint: string
  keywords: string[]
}

export const ORDER_FIELDS: FieldDef[] = [
  {
    field: 'orderId',
    label: 'รหัสคำสั่งซื้อ (Order ID)',
    hint: 'จำเป็น',
    keywords: ['order id', 'orderid', 'หมายเลขคำสั่งซื้อ', 'รหัสคำสั่งซื้อ', 'เลขที่คำสั่งซื้อ', 'order number', 'รหัสการสั่งซื้อ'],
  },
  {
    field: 'sku',
    label: 'รหัสสินค้า (SKU)',
    hint: 'จำเป็น',
    keywords: ['sku', 'เลขอ้างอิง sku', 'sku reference', 'variation', 'รหัสสินค้า', 'sku ของสินค้า'],
  },
  {
    field: 'productName',
    label: 'ชื่อสินค้า',
    hint: 'ทางเลือก',
    keywords: ['product name', 'ชื่อสินค้า', 'รายละเอียดสินค้า', 'ชื่อสินค้า (ภาษาไทย)'],
  },
  {
    field: 'quantity',
    label: 'จำนวนชิ้น',
    hint: 'จำเป็น',
    keywords: ['quantity', 'จำนวน', 'จำนวนชิ้น', 'amount', 'qty', 'จำนวนที่สั่งซื้อ'],
  },
  {
    field: 'orderStatus',
    label: 'สถานะคำสั่งซื้อ',
    hint: 'จำเป็น',
    keywords: ['order status', 'สถานะการสั่งซื้อ', 'สถานะคำสั่งซื้อ', 'สถานะ', 'status'],
  },
  {
    field: 'productPrice',
    label: 'ราคาขาย (ราคาสินค้า)',
    hint: 'จำเป็น',
    keywords: ['product price', 'ราคาขาย', 'ราคาสินค้า', 'ราคารวมส่วนลด', 'original price', 'ราคา', 'subtotal'],
  },
  {
    field: 'commissionFee',
    label: 'ค่าคอมมิชชั่น',
    hint: 'จำเป็น',
    keywords: ['commission', 'ค่าคอมมิชชั่น', 'ค่าคอมมิชชั่นสินค้า', 'คอมมิชชั่น', 'รวมค่าคอมมิชชั่นที่ได้รับชำระ'],
  },
  {
    field: 'paymentFee',
    label: 'ค่าธรรมเนียมการชำระเงิน',
    hint: 'จำเป็น',
    keywords: ['transaction fee', 'payment fee', 'ค่าธรรมเนียมการชำระเงิน', 'ค่าธรรมเนียมการทำธุรกรรม', 'ค่าธรรมเนียม'],
  },
  {
    field: 'serviceFee',
    label: 'ค่าบริการ/คูปอง/โปรโมชั่น',
    hint: 'ทางเลือก',
    keywords: ['service fee', 'small order fee', 'ค่าบริการ', 'คูปอง', 'ส่วนลดจากแพลตฟอร์ม', 'promotion', 'ค่าธรรมเนียมบริการ', 'voucher'],
  },
]

export const INCOME_FIELDS: FieldDef[] = [
  {
    field: 'orderId',
    label: 'รหัสคำสั่งซื้อ (Order ID)',
    hint: 'จำเป็น',
    keywords: ['order id', 'orderid', 'หมายเลขคำสั่งซื้อ', 'รหัสคำสั่งซื้อ', 'เลขที่คำสั่งซื้อ', 'order number'],
  },
  {
    field: 'netPayout',
    label: 'ยอดเงินโอนสุทธิ',
    hint: 'จำเป็น',
    keywords: ['net payout', 'ยอดเงินโอนสุทธิ', 'ยอดโอนสุทธิ', 'total payout', 'amount', 'ยอดเงินที่โอน', 'จ่ายสุทธิ', 'settled amount', 'ยอดเงินที่ได้รับ'],
  },
]

export interface AutoMapResult {
  mapping: FieldMapping[]
  lowConfidenceFields: MappedField[]
}

export function autoMap(headers: string[], fields: FieldDef[]): AutoMapResult {
  const used = new Set<string>()
  const lowConfidenceFields: MappedField[] = []
  const mapping = fields.map((fd) => {
    let best: { col: string | null; score: number; kw: string } = { col: null, score: 0, kw: '' }
    for (const h of headers) {
      if (used.has(h)) continue
      const hl = h.toLowerCase().trim()
      for (const kw of fd.keywords) {
        if (hl === kw) {
          if (best.score < 100) best = { col: h, score: 100, kw }
        } else if (hl.includes(kw)) {
          if (best.score < 70) best = { col: h, score: 70, kw }
        }
      }
    }
    if (best.col) used.add(best.col)
    const confidence: MapConfidence =
      best.score >= 100 ? 'high' : best.score >= 70 ? 'medium' : 'none'
    if (best.col && confidence !== 'high') lowConfidenceFields.push(fd.field)
    return { field: fd.field, column: best.col, confidence, matchedKeyword: best.kw || undefined }
  })
  return { mapping, lowConfidenceFields }
}

function getVal(row: RawRow, mapping: FieldMapping[], field: MappedField): unknown {
  const m = mapping.find((x) => x.field === field)
  if (!m || !m.column) return ''
  return row[m.column]
}

const CANCELLED_PATTERN =
  /(ยกเลิก|ตีกลับ|คืนเงิน|คืนสินค้า|cancel|return|refund|cancelled|canceled|refunded)/i
const COMPLETED_PATTERN =
  /(สำเร็จ|เสร็จสิ้น|จัดส่งสำเร็จ|ส่งมอบสำเร็จ|completed|complete|shipped|delivered|finish|to ship|ready to ship|รอจัดส่ง|กำลังจัดส่ง|อยู่ระหว่างจัดส่ง)/i

export function isCancelledStatus(status: string): boolean {
  return CANCELLED_PATTERN.test(status)
}

export function isCompletedStatus(status: string): boolean {
  return COMPLETED_PATTERN.test(status)
}

export interface CleanResult {
  orders: CleanOrderRow[]
  incomes: CleanIncomeRow[]
  totalRows: number
  acceptedRows: number
  skippedRows: number
  invalidRows: number
  rowIssues: Array<{ rowNumber: number; issues: string[] }>
  duplicateOrderIds: string[]
  totalSales: number
  totalPayout: number
  uniqueOrderIds: number
}

export interface MappingValidation {
  valid: boolean
  issues: string[]
}

export function validateMapping(
  fields: FieldDef[],
  mapping: FieldMapping[],
  headers: string[],
): MappingValidation {
  const issues: string[] = []
  const selectedByField = new Map(mapping.map((item) => [item.field, item.column]))

  for (const field of fields) {
    if (field.hint === 'จำเป็น' && !selectedByField.get(field.field)) {
      issues.push(`ต้องจับคู่คอลัมน์: ${field.label}`)
    }
  }

  const selectedColumns = new Map<string, string[]>()
  for (const item of mapping) {
    if (!item.column) continue
    const field = fields.find((candidate) => candidate.field === item.field)
    if (!headers.includes(item.column)) {
      issues.push(`คอลัมน์ของ ${field?.label ?? item.field} ไม่อยู่ในไฟล์นี้แล้ว`)
    }
    const labels = selectedColumns.get(item.column) ?? []
    labels.push(field?.label ?? item.field)
    selectedColumns.set(item.column, labels)
  }

  for (const [column, labels] of selectedColumns) {
    if (labels.length > 1) {
      issues.push(`คอลัมน์ “${column}” ถูกใช้ซ้ำกับ ${labels.join(' และ ')}`)
    }
  }

  return { valid: issues.length === 0, issues }
}

function parseNumericValue(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  let text = String(value).trim()
  if (!text) return null

  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  if (/^-/.test(text)) negative = true
  text = text.replace(/[฿$€\s]/g, '')
  if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)$/.test(text)) return null

  const parsed = Number(text.replace(/,/g, ''))
  if (!Number.isFinite(parsed)) return null
  return negative ? -Math.abs(parsed) : parsed
}

function parseOptionalFee(value: unknown): number | null {
  const text = String(value ?? '').trim()
  if (!text || /^[-–—]$/.test(text)) return 0
  return parseNumericValue(value)
}

// Record values that needed lenient parsing (currency symbols, commas, parentheses)
// so the user can see which source cells were normalized before calculation
function buildParseWarnings(row: RawRow, mapping: FieldMapping[]): string[] {
  const warnings: string[] = []
  const numericFields: Array<[MappedField, string]> = [
    ['productPrice', 'ราคาขาย'],
    ['commissionFee', 'ค่าคอมมิชชั่น'],
    ['paymentFee', 'ค่าธรรมเนียมชำระเงิน'],
    ['serviceFee', 'ค่าบริการ/คูปอง'],
  ]
  for (const [field, label] of numericFields) {
    const raw = getVal(row, mapping, field)
    if (raw === null || raw === undefined) continue
    const text = String(raw).trim()
    if (/[฿$€,]|^\(.*\)$|\s/.test(text)) {
      warnings.push(`${label}: อ่านค่า “${text}” แบบปรับรูปแบบก่อน`)
    }
  }
  const idRaw = getVal(row, mapping, 'orderId')
  if (idRaw !== null && idRaw !== undefined && /^0\d+$/.test(String(idRaw).trim())) {
    warnings.push('Order ID มีศูนย์นำหน้า — ต้องอ่านเป็นข้อความ')
  }
  return warnings
}

export function cleanAndBuild(
  parsed: ParsedFile,
  mapping: FieldMapping[],
  kind: 'order' | 'income',
): CleanResult {
  const orders: CleanOrderRow[] = []
  const incomes: CleanIncomeRow[] = []
  let skippedRows = 0
  let invalidRows = 0
  const rowIssues: Array<{ rowNumber: number; issues: string[] }> = []
  // Excel data rows start after the header; keep absolute sheet row numbers for evidence
  const rowOffset = parsed.scan.headerRowNumber

  parsed.rows.forEach((row, rowIndex) => {
    const sourceRef: SourceRef = {
      fileName: parsed.fileName,
      sheetName: parsed.sheetName,
      rowNumber: rowOffset + rowIndex,
    }
    const orderId = normalizeId(getVal(row, mapping, 'orderId'))
    if (!orderId) {
      skippedRows++
      rowIssues.push({ rowNumber: sourceRef.rowNumber, issues: ['ไม่มีรหัสคำสั่งซื้อ'] })
      return
    }
    if (kind === 'order') {
      const skuValue = String(getVal(row, mapping, 'sku') ?? '').trim()
      const statusValue = String(getVal(row, mapping, 'orderStatus') ?? '').trim()
      const quantityValue = parseNumericValue(getVal(row, mapping, 'quantity'))
      const productPriceValue = parseNumericValue(getVal(row, mapping, 'productPrice'))
      const commissionRaw = getVal(row, mapping, 'commissionFee')
      const paymentRaw = getVal(row, mapping, 'paymentFee')
      const serviceRaw = getVal(row, mapping, 'serviceFee')
      const commissionValue = parseOptionalFee(commissionRaw)
      const paymentValue = parseOptionalFee(paymentRaw)
      const serviceValue = parseOptionalFee(serviceRaw)
      const issues: string[] = []

      if (!skuValue) issues.push('ไม่มี SKU')
      if (quantityValue === null || quantityValue <= 0 || !Number.isInteger(quantityValue)) {
        issues.push('จำนวนว่าง ไม่ใช่จำนวนเต็มบวก หรือไม่ใช่ตัวเลข')
      }
      if (!statusValue) issues.push('ไม่มีสถานะคำสั่งซื้อ')
      if (productPriceValue === null) issues.push('ราคาขายว่างหรือไม่ใช่ตัวเลข')
      if (commissionValue === null) issues.push('ค่าคอมมิชชั่นไม่ใช่ตัวเลข')
      if (paymentValue === null) issues.push('ค่าธรรมเนียมชำระเงินไม่ใช่ตัวเลข')
      if (serviceValue === null) issues.push('ค่าบริการ/คูปองไม่ใช่ตัวเลข')

      if (issues.length > 0) {
        invalidRows++
        rowIssues.push({ rowNumber: sourceRef.rowNumber, issues })
        return
      }

      orders.push({
        rowIndex,
        orderId,
        sku: skuValue,
        productName: String(getVal(row, mapping, 'productName') ?? '').trim() || '-',
        quantity: Math.round(quantityValue!),
        orderStatus: statusValue,
        productPrice: productPriceValue!,
        commissionFee: Math.abs(commissionValue!),
        paymentFee: Math.abs(paymentValue!),
        serviceFee: Math.abs(serviceValue!),
        sourceRef,
        parseWarnings: buildParseWarnings(row, mapping),
      })
    } else {
      const payoutValue = parseNumericValue(getVal(row, mapping, 'netPayout'))
      if (payoutValue === null) {
        invalidRows++
        rowIssues.push({ rowNumber: sourceRef.rowNumber, issues: ['ยอดเงินโอนว่างหรือไม่ใช่ตัวเลข'] })
        return
      }
      incomes.push({
        rowIndex,
        orderId,
        netPayout: payoutValue,
        sourceRef,
        parseWarnings: [],
      })
    }
  })

  // Duplicate Order ID detection within the same file
  const idCounts = new Map<string, number>()
  if (kind === 'order') {
    for (const o of orders) idCounts.set(o.orderId, (idCounts.get(o.orderId) ?? 0) + 1)
  } else {
    for (const i of incomes) idCounts.set(i.orderId, (idCounts.get(i.orderId) ?? 0) + 1)
  }
  const duplicateOrderIds = [...idCounts.entries()]
    .filter(([, n]) => n > 1)
    .map(([id]) => id)

  const totalSales = orders.reduce((s, o) => s + o.productPrice, 0)
  const totalPayout = incomes.reduce((s, i) => s + i.netPayout, 0)
  const uniqueOrderIds = idCounts.size

  const acceptedRows = kind === 'order' ? orders.length : incomes.length
  return {
    orders,
    incomes,
    totalRows: parsed.rows.length,
    acceptedRows,
    skippedRows,
    invalidRows,
    rowIssues,
    duplicateOrderIds,
    totalSales,
    totalPayout,
    uniqueOrderIds,
  }
}
