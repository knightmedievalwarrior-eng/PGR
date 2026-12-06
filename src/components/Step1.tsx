import { useEffect, useState } from 'react'
import { FileSpreadsheet, Sparkles, AlertTriangle } from 'lucide-react'
import { Dropzone } from './Dropzone'
import { ORDER_FIELDS, INCOME_FIELDS, autoMap, cleanAndBuild } from '../lib/mapper'
import { parseFile } from '../lib/parse'
import { generateMockData, mockToCsv } from '../lib/mock'
import type { FieldMapping, ParsedFile } from '../lib/types'

export interface Step1Output {
  orders: ReturnType<typeof cleanAndBuild>['orders']
  incomes: ReturnType<typeof cleanAndBuild>['incomes']
  hasIncomeFile: boolean
  orderFileName: string
  incomeFileName: string
  platform: string
}

export default function Step1({
  data,
  onDone,
}: {
  data: Step1Output | null
  onDone: (d: Step1Output) => void
}) {
  const [orderFile, setOrderFile] = useState<ParsedFile | null>(null)
  const [incomeFile, setIncomeFile] = useState<ParsedFile | null>(null)
  const [orderMapping, setOrderMapping] = useState<FieldMapping[]>([])
  const [incomeMapping, setIncomeMapping] = useState<FieldMapping[]>([])
  const [parsing, setParsing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  async function handleFile(f: File, kind: 'order' | 'income') {
    setError(null)
    setParsing(true)
    setProgress(0)
    try {
      const parsed = await parseFile(f, setProgress)
      if (parsed.rows.length === 0) {
        setError(`ไฟล์ "${f.name}" ไม่พบข้อมูล — ลองตรวจสอบว่าเป็นไฟล์รายงานจริงจากแพลตฟอร์ม`)
        setParsing(false)
        return
      }
      const mapping =
        kind === 'order'
          ? autoMap(parsed.headers, ORDER_FIELDS)
          : autoMap(parsed.headers, INCOME_FIELDS)
      if (kind === 'order') {
        setOrderFile(parsed)
        setOrderMapping(mapping)
      } else {
        setIncomeFile(parsed)
        setIncomeMapping(mapping)
      }
    } catch {
      setError('ไม่สามารถอ่านไฟล์ได้ — รองรับเฉพาะ .xlsx และ .csv เท่านั้น')
    }
    setParsing(false)
  }

  function loadMock() {
    setError(null)
    const mock = generateMockData()
    const orderCsv = mockToCsv(mock.orderRows, Object.keys(mock.orderRows[0]))
    const incomeCsv = mockToCsv(mock.incomeRows, Object.keys(mock.incomeRows[0]))
    const of = new File([orderCsv], 'ตัวอย่าง-Shopee-Order.all.csv', { type: 'text/csv' })
    const inf = new File([incomeCsv], 'ตัวอย่าง-Shopee-Income.csv', { type: 'text/csv' })
    handleFile(of, 'order').then(() => handleFile(inf, 'income'))
  }

  const canProceed =
    orderFile !== null &&
    orderMapping.some((m) => m.field === 'orderId' && m.column) &&
    !parsing

  function proceed() {
    if (!orderFile || !canProceed) return
    const orderRes = cleanAndBuild(orderFile, orderMapping, 'order')
    const incomeRes = incomeFile ? cleanAndBuild(incomeFile, incomeMapping, 'income') : {
      orders: [],
      incomes: [],
      skippedRows: 0,
    }
    onDone({
      orders: orderRes.orders,
      incomes: incomeRes.incomes,
      hasIncomeFile: incomeFile !== null,
      orderFileName: orderFile.fileName,
      incomeFileName: incomeFile?.fileName ?? '',
      platform: orderFile.detectedPlatform,
    })
  }

  useEffect(() => {
    if (data && !orderFile) {
      // restored state — nothing to do, parent holds results
    }
  }, [data, orderFile])

  const previewRows = orderFile ? orderFile.rows.slice(0, 5) : []

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileSpreadsheet size={18} className="text-emerald-600" />
              นำเข้าไฟล์รายงานจากแพลตฟอร์ม
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              รองรับ .xlsx และ .csv จาก Shopee, TikTok Shop และ Lazada — ประมวลผลบนเครื่องคุณทั้งหมด
            </p>
          </div>
          <button
            type="button"
            onClick={loadMock}
            disabled={parsing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
          >
            <Sparkles size={16} />
            โหลดข้อมูลตัวอย่าง (Load Realistic Mock Data)
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Dropzone
            label="ไฟล์คำสั่งซื้อ (Order Report / Order.all)"
            hint="วางไฟล์ที่นี่ หรือคลิกเพื่อเลือก — จำเป็น"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'order')}
            fileLabel={orderFile?.fileName ?? null}
            onClear={() => {
              setOrderFile(null)
              setOrderMapping([])
            }}
            disabled={parsing}
          />
          <Dropzone
            label="ไฟล์สรุปรายได้/ยอดโอน (Income / Settlement)"
            hint="วางไฟล์ที่นี่ หรือคลิกเพื่อเลือก — ไม่บังคับ"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'income')}
            fileLabel={incomeFile?.fileName ?? null}
            onClear={() => {
              setIncomeFile(null)
              setIncomeMapping([])
            }}
            disabled={parsing}
          />
        </div>

        {parsing && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-600">
              <span>กำลังประมวลผลไฟล์…</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}
      </section>

      {orderFile && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            จับคู่คอลัมน์อัจฉริยะ — ไฟล์คำสั่งซื้อ
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              ตรวจพบ: {orderFile.detectedPlatform} · {orderFile.rows.length.toLocaleString('th-TH')} แถว
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            ระบบเดาหัวคอลัมน์อัตโนมัติ คุณสามารถเปลี่ยนได้หากแพลตฟอร์มเปลี่ยนเทมเพลต
          </p>
          <MappingTable
            headers={orderFile.headers}
            mapping={orderMapping}
            fields={ORDER_FIELDS}
            onChange={(field, col) =>
              setOrderMapping((prev) =>
                prev.map((m) => (m.field === field ? { ...m, column: col } : m)),
              )
            }
          />
          {previewRows.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    {orderMapping
                      .filter((m) => m.column)
                      .map((m) => (
                        <th key={m.field} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {ORDER_FIELDS.find((f) => f.field === m.field)?.label}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row, i) => (
                    <tr key={i}>
                      {orderMapping
                        .filter((m) => m.column)
                        .map((m) => (
                          <td key={m.field} className="whitespace-nowrap px-3 py-1.5 text-slate-700">
                            {String(row[m.column!] ?? '')}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {incomeFile && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            จับคู่คอลัมน์อัจฉริยะ — ไฟล์สรุปรายได้
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              {incomeFile.detectedPlatform} · {incomeFile.rows.length.toLocaleString('th-TH')} แถว
            </span>
          </h2>
          <MappingTable
            headers={incomeFile.headers}
            mapping={incomeMapping}
            fields={INCOME_FIELDS}
            onChange={(field, col) =>
              setIncomeMapping((prev) =>
                prev.map((m) => (m.field === field ? { ...m, column: col } : m)),
              )
            }
          />
        </section>
      )}

      {orderFile && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={proceed}
            disabled={!canProceed}
            className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ถัดไป: คลังต้นทุนสินค้า SKU →
          </button>
        </div>
      )}
    </div>
  )
}

function MappingTable({
  headers,
  mapping,
  fields,
  onChange,
}: {
  headers: string[]
  mapping: FieldMapping[]
  fields: typeof ORDER_FIELDS
  onChange: (field: FieldMapping['field'], col: string | null) => void
}) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-semibold">ข้อมูลที่ระบบต้องใช้</th>
            <th className="px-3 py-2 font-semibold">คอลัมน์จากไฟล์</th>
            <th className="px-3 py-2 font-semibold">สถานะ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {fields.map((fd) => {
            const m = mapping.find((x) => x.field === fd.field)
            const required = fd.hint === 'จำเป็น'
            const ok = !!m?.column
            return (
              <tr key={fd.field}>
                <td className="px-3 py-2">
                  <span className="font-medium text-slate-800">{fd.label}</span>
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      required ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {fd.hint}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <select
                    value={m?.column ?? ''}
                    onChange={(e) => onChange(fd.field, e.target.value || null)}
                    className="w-full max-w-xs rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">— ไม่ใช้ —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2">
                  {ok ? (
                    <span className="text-xs font-semibold text-emerald-600">พร้อมใช้</span>
                  ) : required ? (
                    <span className="text-xs font-semibold text-rose-600">ต้องระบุ</span>
                  ) : (
                    <span className="text-xs text-slate-400">ข้ามได้</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
