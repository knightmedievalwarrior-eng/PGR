import { useMemo } from 'react'
import { Package, Download, Upload, AlertTriangle } from 'lucide-react'
import type { CleanOrderRow, SkuVault } from '../lib/types'
import { formatBaht } from '../lib/reconcile'

export default function Step2({
  orders,
  vault,
  onChange,
  onDone,
}: {
  orders: CleanOrderRow[]
  vault: SkuVault
  onChange: (v: SkuVault) => void
  onDone: () => void
}) {
  // Total units sold per SKU (exclude cancelled line items from urgency but still list)
  const skuList = useMemo(() => {
    const map = new Map<string, { units: number; known: boolean }>()
    for (const o of orders) {
      const cur = map.get(o.sku) ?? { units: 0, known: vault.costs[o.sku] !== undefined }
      cur.units += o.quantity
      map.set(o.sku, cur)
    }
    return Array.from(map.entries())
      .map(([sku, v]) => ({ sku, ...v }))
      .sort((a, b) => (a.known === b.known ? b.units - a.units : a.known ? 1 : -1))
  }, [orders, vault.costs])

  const filled = skuList.filter((s) => s.known).length
  const total = skuList.length

  function exportBackup(format: 'json' | 'csv') {
    let blob: Blob
    if (format === 'json') {
      blob = new Blob([JSON.stringify({ ...vault, exportedAt: new Date().toISOString() }, null, 2)], {
        type: 'application/json',
      })
    } else {
      const lines = ['SKU,ต้นทุนต่อชิ้น']
      for (const [sku, e] of Object.entries(vault.costs)) {
        lines.push(`"${sku.replace(/"/g, '""')}",${e.cost}`)
      }
      lines.push(`"[ค่าแพ็กต่อออเดอร์]",${vault.packingCost}`)
      blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `profitguard-cost-backup.${format}`
    a.click()
    URL.revokeObjectURL(url)
  }

  function importBackup(file: File) {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const text = String(reader.result)
        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(text)
          const costs = parsed.costs ?? parsed
          const next: SkuVault = {
            packingCost: Number(parsed.packingCost ?? vault.packingCost) || 0,
            costs: {},
          }
          for (const [k, v] of Object.entries(costs)) {
            const cost = typeof v === 'object' && v !== null ? (v as { cost?: number }).cost : v
            const n = Number(cost)
            if (Number.isFinite(n) && k) next.costs[k] = { cost: n }
          }
          onChange(next)
        } else {
          const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).slice(1)
          const next: SkuVault = { packingCost: vault.packingCost, costs: { ...vault.costs } }
          for (const line of lines) {
            if (!line.trim()) continue
            const m = line.match(/^"((?:[^"]|"")*)",(.*)$/) ?? line.match(/^([^,]+),(.*)$/)
            if (!m) continue
            const sku = (m[1] ?? '').replace(/""/g, '"').trim()
            const val = Number(m[2])
            if (!sku || !Number.isFinite(val)) continue
            if (sku === '[ค่าแพ็กต่อออเดอร์]') {
              next.packingCost = val
            } else {
              next.costs[sku] = { cost: val }
            }
          }
          onChange(next)
        }
      } catch {
        alert('ไม่สามารถอ่านไฟล์สำรองได้ — ตรวจสอบว่าเป็นไฟล์ที่ส่งออกจากระบบนี้')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Package size={18} className="text-emerald-600" />
              คลังต้นทุนสินค้า SKU
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              กรอกต้นทุนต่อชิ้นของแต่ละ SKU — ระบบบันทึกอัตโนมัติในเครื่องคุณ (localStorage)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload size={14} />
              นำเข้าไฟล์สำรอง
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) importBackup(f)
                  e.target.value = ''
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => exportBackup('json')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download size={14} /> สำรองต้นทุน (.json)
            </button>
            <button
              type="button"
              onClick={() => exportBackup('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download size={14} /> สำรองต้นทุน (.csv)
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-lg bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="text-sm font-semibold text-slate-800">
              กรอกต้นทุนแล้ว{' '}
              <span className={filled === total ? 'text-emerald-600' : 'text-amber-600'}>
                {filled}/{total} SKU
              </span>
            </div>
            <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all ${filled === total ? 'bg-emerald-500' : 'bg-amber-500'}`}
                style={{ width: `${total ? (filled / total) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">
              ค่าแพ็ก/ค่ากล่องต่อออเดอร์ (บาท):
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={vault.packingCost || ''}
              onChange={(e) =>
                onChange({ ...vault, packingCost: Number(e.target.value) || 0 })
              }
              placeholder="0.00"
              className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {filled < total && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
            ยังมี SKU ที่ยังไม่ได้กรอกต้นทุน — ระบบจะคำนวณกำไรด้วยต้นทุน 0 บาทสำหรับ SKU เหล่านั้น (กำไรจะสูงเกินจริง)
          </div>
        )}

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 font-semibold">จำนวนที่ขายได้ (ชิ้น)</th>
                <th className="px-3 py-2 font-semibold">ต้นทุนต่อชิ้น (บาท)</th>
                <th className="px-3 py-2 font-semibold">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {skuList.map((s) => (
                <tr key={s.sku} className={s.known ? '' : 'bg-amber-50/60'}>
                  <td className="px-3 py-2 font-medium text-slate-800">{s.sku}</td>
                  <td className="px-3 py-2 text-slate-600">{s.units}</td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={vault.costs[s.sku]?.cost ?? ''}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        const next: SkuVault = {
                          ...vault,
                          costs: { ...vault.costs },
                        }
                        if (e.target.value === '' || !Number.isFinite(n)) {
                          delete next.costs[s.sku]
                        } else {
                          next.costs[s.sku] = { cost: n }
                        }
                        onChange(next)
                      }}
                      placeholder="0.00"
                      className="w-28 rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                  </td>
                  <td className="px-3 py-2">
                    {s.known ? (
                      <span className="text-xs font-semibold text-emerald-600">
                        บันทึกแล้ว · ต้นทุนรวม {formatBaht((vault.costs[s.sku]?.cost ?? 0) * s.units)} บาท
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-600">
                        SKU ใหม่ — ยังไม่มีต้นทุน
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {skuList.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-sm text-slate-400">
                    ยังไม่มีข้อมูล — กลับไปนำเข้าไฟล์ในขั้นตอนที่ 1
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
        >
          ถัดไป: เอนจินกระทบยอด →
        </button>
      </div>
    </div>
  )
}
