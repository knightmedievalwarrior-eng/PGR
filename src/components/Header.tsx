import { useMemo, useState } from 'react'
import { ShieldCheck, WifiOff } from 'lucide-react'

export default function Header() {
  const [online, setOnline] = useState(navigator.onLine)

  useMemo(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight text-slate-900">
              ProfitGuard Reconcile
            </h1>
            <p className="text-xs text-slate-500">
              ระบบกระทบยอด &amp; คำนวณกำไรจริงสำหรับร้านค้าออนไลน์
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <WifiOff size={14} className="hidden sm:block" />
            🔒 ทำงานบนเครื่องของคุณ 100% (Offline Ready - ไม่มีการส่งข้อมูลออกนอกเครื่อง)
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold ring-1 ${
              online
                ? 'bg-sky-50 text-sky-700 ring-sky-200'
                : 'bg-slate-100 text-slate-600 ring-slate-300'
            }`}
          >
            {online ? 'ออนไลน์ (ไม่จำเป็น)' : 'โหมดออฟไลน์ — ใช้งานได้ปกติ'}
          </span>
        </div>
      </div>
    </header>
  )
}
