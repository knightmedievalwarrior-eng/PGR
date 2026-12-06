import type { CleanIncomeRow, CleanOrderRow, FieldMapping, MappedField, ParsedFile, RawRow } from './types'
import { cleanCurrency, normalizeId } from './parse'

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
    keywords: ['product name', 'ชื่อสินค้า', 'รายละเอียดสินค้า', 'product', 'ชื่อสินค้า (ภาษาไทย)'],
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

export function autoMap(headers: string[], fields: FieldDef[]): FieldMapping[] {
  const used = new Set<string>()
  return fields.map((fd) => {
    let best: { col: string | null; score: number } = { col: null, score: 0 }
    for (const h of headers) {
      if (used.has(h)) continue
      const hl = h.toLowerCase().trim()
      for (const kw of fd.keywords) {
        if (hl === kw) {
          if (best.score < 100) best = { col: h, score: 100 }
        } else if (hl.includes(kw)) {
          if (best.score < 70) best = { col: h, score: 70 }
        }
      }
    }
    if (best.col) used.add(best.col)
    return { field: fd.field, column: best.col }
  })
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
  skippedRows: number
}

export function cleanAndBuild(
  parsed: ParsedFile,
  mapping: FieldMapping[],
  kind: 'order' | 'income',
): CleanResult {
  const orders: CleanOrderRow[] = []
  const incomes: CleanIncomeRow[] = []
  let skippedRows = 0

  parsed.rows.forEach((row, rowIndex) => {
    const orderId = normalizeId(getVal(row, mapping, 'orderId'))
    if (!orderId) {
      skippedRows++
      return
    }
    if (kind === 'order') {
      orders.push({
        rowIndex,
        orderId,
        sku: String(getVal(row, mapping, 'sku') ?? '').trim() || '(ไม่ระบุ SKU)',
        productName: String(getVal(row, mapping, 'productName') ?? '').trim() || '-',
        quantity: Math.max(0, Math.round(cleanCurrency(getVal(row, mapping, 'quantity')))),
        orderStatus: String(getVal(row, mapping, 'orderStatus') ?? '').trim(),
        productPrice: cleanCurrency(getVal(row, mapping, 'productPrice')),
        commissionFee: Math.abs(cleanCurrency(getVal(row, mapping, 'commissionFee'))),
        paymentFee: Math.abs(cleanCurrency(getVal(row, mapping, 'paymentFee'))),
        serviceFee: Math.abs(cleanCurrency(getVal(row, mapping, 'serviceFee'))),
      })
    } else {
      incomes.push({
        rowIndex,
        orderId,
        netPayout: cleanCurrency(getVal(row, mapping, 'netPayout')),
      })
    }
  })

  return { orders, incomes, skippedRows }
}
