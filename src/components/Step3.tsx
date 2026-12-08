import { useMemo } from 'react'
import {
  TrendingUp,
  Landmark,
  Coins,
  Package,
  AlertOctagon,
  Timer,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react'
import type { Kpis, ReconciledOrder } from '../lib/types'
import { formatBaht } from '../lib/reconcile'

export default function Step3({
  orders,
  kpis,
  onDone,
}: {
  orders: ReconciledOrder[]
  kpis: Kpis
  onDone: () => void
}) {
  const topLosses = useMemo(
    () =>
      orders
        .filter((o) => o.netProfit !== null && o.netProfit < 0 && o.status !== 'cancelled')
        .sort((a, b) => (a.netProfit ?? 0) - (b.netProfit ?? 0))
        .slice(0, 5),
    [orders],
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard
          icon={<TrendingUp size={18} />}
          label="ยอดขายรวม (Gross Sales)"
          value={`${formatBaht(kpis.grossSales)} ฿`}
          tone="sky"
        />
        <KpiCard
          icon={<Landmark size={18} />}
          label="ค่าธรรมเนียมแพลตฟอร์มรวม"
          value={`${formatBaht(kpis.totalFees)} ฿`}
          sub={`คอมมิชชั่น ${formatBaht(kpis.totalCommission)} · ชำระเงิน ${formatBaht(kpis.totalPaymentFee)} · บริการ/คูปอง ${formatBaht(kpis.totalServiceFee)}`}
          tone="amber"
        />
        <KpiCard
          icon={<Coins size={18} />}
          label="ยอดเงินโอนสุทธิจริง"
          value={`${formatBaht(kpis.actualPayout)} ฿`}
          tone="sky"
        />
        <KpiCard
          icon={<Package size={18} />}
          label="ต้นทุนสินค้า & ค่าแพ็ก (ทุกออเดอร์)"
          value={`${formatBaht(kpis.totalCogs + kpis.totalPacking)} ฿`}
          sub={`สินค้า ${formatBaht(kpis.totalCogs)} · แพ็ก ${formatBaht(kpis.totalPacking)} · รวมออเดอร์รอโอน`}
          tone="slate"
        />
        <KpiCard
          icon={<TrendingUp size={18} />}
          label="กำไรสุทธิที่รับรู้แล้ว"
          value={`${formatBaht(kpis.netProfit)} ฿`}
          sub={`Margin ${kpis.netMargin.toFixed(2)}% ของยอดขายที่มีรายการโอนแล้ว`}
          tone={kpis.netProfit >= 0 ? 'emerald' : 'rose'}
          highlight
        />
        <KpiCard
          icon={<Timer size={18} />}
          label="กำไรคาดการณ์จากออเดอร์รอโอน"
          value={`${formatBaht(kpis.pendingProfitEstimate)} ฿`}
          sub={`จาก ${kpis.pendingCount.toLocaleString('th-TH')} ออเดอร์ · ยังไม่ใช่กำไรที่รับเงินจริง`}
          tone="amber"
        />
        <KpiCard
          icon={<AlertOctagon size={18} />}
          label="ส่วนต่าง/ค้างโอนที่ต้องตรวจสอบ"
          value={`${formatBaht(Math.abs(kpis.discrepancyAmount) + kpis.pendingAmount)} ฿`}
          sub={`โดนหักเกิน ${formatBaht(Math.abs(kpis.discrepancyAmount))} · ค้างโอน ${formatBaht(kpis.pendingAmount)}`}
          tone={kpis.discrepancyAmount < 0 ? 'rose' : 'slate'}
        />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">สถานะการกระทบยอดรายออเดอร์</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusPill
            label="กระทบยอดตรงกัน"
            count={kpis.matchedCount}
            cls="bg-emerald-50 text-emerald-700 ring-emerald-200"
            icon={<CheckCircle2 size={16} />}
          />
          <StatusPill
            label="ยอดโอนไม่ตรง / ถูกหักผิดปกติ"
            count={kpis.discrepancyCount}
            cls="bg-rose-50 text-rose-700 ring-rose-200"
            icon={<AlertOctagon size={16} />}
          />
          <StatusPill
            label="รอโอนเงิน / ยังไม่เข้ารอบบิล"
            count={kpis.pendingCount}
            cls="bg-amber-50 text-amber-700 ring-amber-200"
            icon={<Timer size={16} />}
          />
          <StatusPill
            label="ยกเลิก / ตีกลับ / คืนเงิน"
            count={kpis.cancelledCount}
            cls="bg-slate-100 text-slate-600 ring-slate-300"
            icon={<ArrowRight size={16} className="rotate-180" />}
          />
        </div>

        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          สูตรคำนวณกำไรต่อออเดอร์:{' '}
          <span className="font-semibold text-slate-800">
            สำหรับออเดอร์ปกติ กำไรที่รับรู้ = ยอดโอนจริง − ต้นทุนสินค้า − ค่าแพ็ก
          </span>
        </p>
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ออเดอร์ที่ยังไม่มีรายการโอนจะแสดงกำไรคาดการณ์จากยอดที่คาดว่าจะได้รับแยกต่างหาก และไม่นับเป็นกำไร/ขาดทุนจริง
        </p>
        <p className="mt-2 text-xs text-slate-500">
          หมายเหตุ: การคิดกำไรกรณียกเลิก/คืนเงินยังใช้กติกาแยกและต้องตรวจสอบกับรายงานจริงของแต่ละแพลตฟอร์ม
        </p>
      </section>

      {topLosses.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            5 ออเดอร์ที่ขาดทุนหนักที่สุด
          </h2>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Order ID</th>
                  <th className="px-3 py-2 font-semibold">SKU</th>
                  <th className="px-3 py-2 text-right font-semibold">กำไร/ขาดทุน (บาท)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topLosses.map((o) => (
                  <tr key={o.orderId}>
                    <td className="px-3 py-2 font-mono text-xs text-slate-700">{o.orderId}</td>
                    <td className="px-3 py-2 text-slate-600">{o.sku}</td>
                    <td className="px-3 py-2 text-right font-bold text-rose-600">
                      −{formatBaht(Math.abs(o.netProfit ?? 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
        >
          ถัดไป: ศูนย์ตรวจจับจุดรั่วไหล →
        </button>
      </div>
    </div>
  )
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  tone,
  highlight,
}: {
  icon: React.ReactNode
  label: string
  value: string
  sub?: string
  tone: 'sky' | 'amber' | 'emerald' | 'rose' | 'slate'
  highlight?: boolean
}) {
  const tones = {
    sky: 'bg-sky-50 text-sky-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    rose: 'bg-rose-50 text-rose-600',
    slate: 'bg-slate-100 text-slate-500',
  }
  return (
    <div
      className={`rounded-xl border bg-white p-4 shadow-sm ${
        highlight
          ? 'border-emerald-300 ring-2 ring-emerald-200'
          : 'border-slate-200'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tones[tone]}`}>
          {icon}
        </span>
        <p className="text-xs font-medium text-slate-500">{label}</p>
      </div>
      <p
        className={`mt-2 text-lg font-bold sm:text-xl ${
          tone === 'rose' ? 'text-rose-600' : tone === 'emerald' ? 'text-emerald-600' : 'text-slate-900'
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-[11px] leading-snug text-slate-400">{sub}</p>}
    </div>
  )
}

function StatusPill({
  label,
  count,
  cls,
  icon,
}: {
  label: string
  count: number
  cls: string
  icon: React.ReactNode
}) {
  return (
    <div className={`flex items-center justify-between rounded-lg px-3 py-2.5 ring-1 ${cls}`}>
      <span className="flex items-center gap-2 text-xs font-medium">
        {icon}
        {label}
      </span>
      <span className="text-base font-bold">{count.toLocaleString('th-TH')}</span>
    </div>
  )
}
