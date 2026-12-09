import { useMemo, useState } from 'react'
import { Search, X, FileSearch, CheckCircle2 } from 'lucide-react'
import type { ReconciledOrder } from '../lib/types'
import {
  formatBaht,
  differenceTypeLabel,
} from '../lib/reconcile'

export interface ReviewRecord {
  reviewed: boolean
  note: string
}

export default function Step4({
  orders,
  orphanIncomes,
  invalidRows,
  onSetReview,
}: {
  orders: ReconciledOrder[]
  orphanIncomes: Array<{ orderId: string; total: number; sourceRefs: { fileName: string; sheetName: string; rowNumber: number }[] }>
  invalidRows: Array<{ rowNumber: number; issues: string[] }>
  onSetReview: (orderId: string, state: ReviewRecord) => void
}) {
  const [query, setQuery] = useState('')
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false)
  const [selected, setSelected] = useState<ReconciledOrder | null>(null)

  const actionable = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'discrepancy' || o.status === 'pending')
        .sort((a, b) => Math.abs(b.discrepancy) - Math.abs(a.discrepancy)),
    [orders],
  )

  const summary = useMemo(() => {
    const shortfall = actionable
      .filter((o) => o.discrepancy < 0)
      .reduce((s, o) => s + Math.abs(o.discrepancy), 0)
    const overpaid = actionable
      .filter((o) => o.discrepancy > 0)
      .reduce((s, o) => s + o.discrepancy, 0)
    const pendingMoney = orders
      .filter((o) => o.status === 'pending')
      .reduce((s, o) => s + o.expectedPayout, 0)
    return {
      totalToFollow: shortfall + pendingMoney,
      shortfallCount: actionable.filter((o) => o.discrepancy < 0).length,
      overpaidCount: actionable.filter((o) => o.discrepancy > 0).length,
      noSettlementCount: orders.filter((o) => o.status === 'pending').length,
      orphanCount: orphanIncomes.length,
      invalidCount: invalidRows.length,
      missingCostSku: new Set(
        orders.filter((o) => o.dataCompleteness === 'incomplete').flatMap((o) => o.skus),
      ).size,
      reviewedCount: orders.filter((o) => o.reviewState.reviewed).length,
      actionableCount: actionable.length,
    }
  }, [orders, actionable, orphanIncomes, invalidRows])

  const filteredRows = useMemo(() => {
    let list = actionable
    if (onlyUnreviewed) list = list.filter((o) => !o.reviewState.reviewed)
    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (o) => o.orderId.toLowerCase().includes(q) || o.sku.toLowerCase().includes(q),
      )
    }
    return list
  }, [actionable, query, onlyUnreviewed])

  return (
    <div className="space-y-4">
      <section className="rounded-xl border-2 border-rose-300 bg-white p-4 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">สรุปสิ่งที่ต้องตรวจ</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          เรียงตามจำนวนเงินที่ต้องตามจากมากไปน้อย — ตัวเลขชุดนี้คือเงินที่คุณอาจได้รับไม่ครบ
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <BigStat label="เงินที่ต้องตามทั้งหมด" value={`${formatBaht(summary.totalToFollow)} ฿`} tone="rose" />
          <BigStat label="ยอดโอนขาด" value={summary.shortfallCount.toLocaleString('th-TH')} tone="rose" />
          <BigStat label="ยอดโอนเกิน" value={summary.overpaidCount.toLocaleString('th-TH')} tone="sky" />
          <BigStat label="ไม่มีรายการ Settlement" value={summary.noSettlementCount.toLocaleString('th-TH')} tone="amber" />
          <BigStat label="รายการโอนที่ไม่พบ Order" value={summary.orphanCount.toLocaleString('th-TH')} tone="amber" />
          <BigStat label="SKU ไม่มีต้นทุน" value={summary.missingCostSku.toLocaleString('th-TH')} tone="amber" />
          <BigStat
            label="ตรวจแล้ว"
            value={`${summary.reviewedCount}/${summary.actionableCount}`}
            tone="emerald"
          />
        </div>
        {summary.invalidCount > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            มีแถวที่อ่านไม่ได้ {summary.invalidCount.toLocaleString('th-TH')} แถว (ดูในหน้าส่งออก → Data Quality Report)
          </p>
        )}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาด้วย Order ID หรือ SKU…"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={onlyUnreviewed}
            onChange={(e) => setOnlyUnreviewed(e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          แสดงเฉพาะที่ยังไม่ตรวจ
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-xs sm:text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-3 py-2 font-semibold">Order ID</th>
              <th className="px-3 py-2 text-right font-semibold">จำนวนเงินที่ต่าง</th>
              <th className="px-3 py-2 font-semibold">สาเหตุที่ตรวจพบ</th>
              <th className="px-3 py-2 font-semibold">สถานะหลักฐาน</th>
              <th className="px-3 py-2 font-semibold">ไฟล์และแถวต้นทาง</th>
              <th className="px-3 py-2 text-center font-semibold">ตรวจแล้ว</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRows.map((o) => (
              <tr key={o.orderId} className={o.discrepancy < 0 ? 'bg-rose-50/40' : ''}>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-700">
                  {o.orderId}
                </td>
                <td
                  className={`px-3 py-2 text-right font-bold ${
                    o.discrepancy < 0 ? 'text-rose-600' : o.discrepancy > 0 ? 'text-sky-600' : 'text-slate-500'
                  }`}
                >
                  {o.status === 'pending'
                    ? `${formatBaht(o.expectedPayout)} (ค้างโอน)`
                    : o.discrepancy > 0
                      ? `+${formatBaht(o.discrepancy)}`
                      : formatBaht(o.discrepancy)}
                </td>
                <td className="px-3 py-2 text-slate-700">{differenceTypeLabel(o.differenceType)}</td>
                <td className="px-3 py-2">
                  {o.differenceType === 'unknown_difference' ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-300">
                      ยังไม่พิสูจน์
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                      มีหลักฐานจากไฟล์
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-xs text-slate-500">
                  {formatRefs(o.sourceRefs)}
                  {o.matchedIncomeRows.length > 0 && ` · โอน: ${formatRefs(o.matchedIncomeRows)}`}
                </td>
                <td className="px-3 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={o.reviewState.reviewed}
                    onChange={(e) =>
                      onSetReview(o.orderId, { ...o.reviewState, reviewed: e.target.checked })
                    }
                    className="h-4 w-4 cursor-pointer accent-emerald-600"
                  />
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => setSelected(o)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <FileSearch size={12} /> ดูหลักฐาน
                  </button>
                </td>
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                  {query
                    ? 'ไม่พบรายการที่ค้นหา'
                    : 'ไม่มีรายการที่ต้องตรวจ — ยอดกระทบยอดตรงกันทั้งหมด'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {orphanIncomes.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 text-sm">
          <h3 className="font-bold text-amber-900">
            เงินที่โอนเข้าแต่ไม่พบในไฟล์ Order ({orphanIncomes.length.toLocaleString('th-TH')} รายการ)
          </h3>
          <ul className="mt-2 space-y-1 text-xs text-amber-900">
            {orphanIncomes.slice(0, 10).map((o) => (
              <li key={o.orderId}>
                Order ID {o.orderId}: โอนรวม {formatBaht(o.total)} บาท · จาก {formatRefs(o.sourceRefs)}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-amber-800">
            ต้องตรวจต่อ: เปิดไฟล์ Order ว่ามี ID นี้หรือไม่ หรือรายการนี้อาจมาจากช่องทางขายอื่น
          </p>
        </section>
      )}

      {selected && (
        <EvidenceDrawer
          order={selected}
          onClose={() => setSelected(null)}
          onSetReview={(state) => onSetReview(selected.orderId, state)}
        />
      )}
    </div>
  )
}

function formatRefs(refs: { fileName: string; sheetName: string; rowNumber: number }[]): string {
  const unique = new Map<string, number[]>()
  for (const r of refs) {
    const key = `${r.fileName} (${r.sheetName})`
    const arr = unique.get(key) ?? []
    arr.push(r.rowNumber)
    unique.set(key, arr)
  }
  return [...unique.entries()]
    .map(([file, rows]) => `${file} แถว ${rows.join(', ')}`)
    .join(' · ')
}

function BigStat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: 'rose' | 'amber' | 'emerald' | 'sky'
}) {
  const color = {
    rose: 'text-rose-700',
    amber: 'text-amber-700',
    emerald: 'text-emerald-700',
    sky: 'text-sky-700',
  }[tone]
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-base font-bold ${color}`}>{value}</div>
    </div>
  )
}

function EvidenceDrawer({
  order,
  onClose,
  onSetReview,
}: {
  order: ReconciledOrder
  onClose: () => void
  onSetReview: (state: ReviewRecord) => void
}) {
  const [note, setNote] = useState(order.reviewState.note)
  const [saved, setSaved] = useState(false)

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
      <div
        className="h-full w-full max-w-lg overflow-y-auto bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">หลักฐาน: {order.orderId}</h3>
            <p className="text-xs text-slate-500">
              {order.productName} · {order.sku} · สถานะ {differenceTypeLabel(order.differenceType)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex justify-between py-0.5">
            <span className="text-slate-500">ราคาสินค้ารวม</span>
            <span className="font-semibold">{formatBaht(order.productPrice)} บาท</span>
          </div>
          <div className="flex justify-between py-0.5">
            <span className="text-slate-500">ค่าธรรมเนียมรวม</span>
            <span className="font-semibold">−{formatBaht(order.totalFees)} บาท</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 py-0.5">
            <span className="text-slate-500">คาดว่าจะได้รับ (คำนวณจากไฟล์)</span>
            <span className="font-semibold">{formatBaht(order.expectedPayout)} บาท</span>
          </div>
          <div className="flex justify-between py-0.5">
            <span className="text-slate-500">ยอดโอนจริง (พบจากไฟล์)</span>
            <span className="font-semibold">
              {order.actualPayout === null ? 'ไม่พบรายการ' : `${formatBaht(order.actualPayout)} บาท`}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-200 py-0.5">
            <span className="text-slate-700">ส่วนต่าง</span>
            <span
              className={`font-bold ${
                order.discrepancy < 0 ? 'text-rose-600' : order.discrepancy > 0 ? 'text-sky-600' : 'text-emerald-600'
              }`}
            >
              {order.status === 'pending' ? 'ยังไม่มีรายการโอน' : formatBaht(order.discrepancy) + ' บาท'}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <h4 className="text-sm font-bold text-slate-800">ข้อมูลจากไฟล์</h4>
          <ul className="mt-2 space-y-2 text-xs">
            {order.sourceRefs.length > 0 && (
              <li className="rounded-lg border border-slate-200 p-2">
                <p className="font-semibold text-slate-700">ไฟล์ Order</p>
                <p className="text-slate-500">{formatRefs(order.sourceRefs)}</p>
                <p className="text-slate-500">
                  สถานะในไฟล์: {order.orderStatus} · จำนวน {order.quantity} ชิ้น · ราคารวม {formatBaht(order.productPrice)} บาท
                </p>
              </li>
            )}
            {order.matchedIncomeRows.length > 0 && (
              <li className="rounded-lg border border-slate-200 p-2">
                <p className="font-semibold text-slate-700">ไฟล์ Settlement / ยอดโอน</p>
                <p className="text-slate-500">{formatRefs(order.matchedIncomeRows)}</p>
                <p className="text-slate-500">
                  ยอดโอนที่อ่านได้: {order.actualPayout === null ? '—' : `${formatBaht(order.actualPayout)} บาท`}
                </p>
              </li>
            )}
          </ul>
        </div>

        <div className="mt-4">
          <h4 className="text-sm font-bold text-slate-800">สูตรที่ใช้</h4>
          <p className="mt-1 rounded bg-slate-50 p-2 font-mono text-xs text-slate-700">
            คาดว่าจะได้รับ = ราคาสินค้า − (คอมฯ + ค่าธรรมเนียมชำระ + ค่าบริการ) ={' '}
            {formatBaht(order.productPrice)} − {formatBaht(order.totalFees)} = {formatBaht(order.expectedPayout)}
          </p>
          <p className="mt-1 rounded bg-slate-50 p-2 font-mono text-xs text-slate-700">
            ส่วนต่าง = ยอดโอนจริง − คาดว่าจะได้รับ ={' '}
            {order.actualPayout === null ? '—' : `${formatBaht(order.actualPayout)} − ${formatBaht(order.expectedPayout)}`}{' '}
            = {order.status === 'pending' ? '—' : formatBaht(order.discrepancy)}
          </p>
        </div>

        <div className="mt-4">
          <h4 className="text-sm font-bold text-slate-800">สิ่งที่ระบบพิสูจน์ได้ และยังพิสูจน์ไม่ได้</h4>
          <ul className="mt-2 space-y-2 text-xs">
            {order.evidence.map((e, i) => (
              <li key={i} className="rounded-lg border border-slate-200 p-2">
                <p className="font-semibold text-slate-700">{e.label}</p>
                <p className="text-slate-500">{e.detail}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 rounded-lg border border-slate-200 p-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={order.reviewState.reviewed}
              onChange={(e) => onSetReview({ ...order.reviewState, reviewed: e.target.checked, note })}
              className="h-4 w-4 accent-emerald-600"
            />
            <CheckCircle2 size={16} className="text-emerald-600" />
            ตรวจสอบแล้ว
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="หมายเหตุของคุณ เช่น โทรสอบถามแพลตฟอร์มแล้ว รอคำตอบ"
            rows={3}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onSetReview({ reviewed: order.reviewState.reviewed, note })
              setSaved(true)
              setTimeout(() => setSaved(false), 1500)
            }}
            className="mt-2 w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800"
          >
            {saved ? 'บันทึกหมายเหตุแล้ว' : 'บันทึกหมายเหตุ'}
          </button>
          <p className="mt-1 text-[11px] text-slate-400">
            สถานะและหมายเหตุถูกเก็บไว้ในเครื่องของคุณ และจะยังอยู่หลังปิดหน้าเว็บ
          </p>
        </div>
      </div>
    </div>
  )
}
