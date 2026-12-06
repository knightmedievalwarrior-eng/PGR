import { useState } from 'react'
import Header from './components/Header'
import Stepper from './components/Stepper'
import Step1, { type Step1Output } from './components/Step1'
import Step2 from './components/Step2'
import Step3 from './components/Step3'
import Step4 from './components/Step4'
import Step5 from './components/Step5'
import { reconcile, computeKpis } from './lib/reconcile'
import { loadVault } from './lib/storage'
import type { Kpis, ReconciledOrder, SkuVault } from './lib/types'

const STEPS = [
  { id: 1, title: 'นำเข้าไฟล์ & จับคู่คอลัมน์' },
  { id: 2, title: 'คลังต้นทุนสินค้า SKU' },
  { id: 3, title: 'เอนจินกระทบยอด' },
  { id: 4, title: 'ศูนย์ตรวจจับจุดรั่วไหล' },
  { id: 5, title: 'ปิดงบ & ส่งออกรายงาน' },
]

interface Session {
  step1: Step1Output
  reconciled: ReconciledOrder[]
  kpis: Kpis
}

export default function App() {
  const [current, setCurrent] = useState(1)
  const [step1Data, setStep1Data] = useState<Step1Output | null>(null)
  const [vault, setVault] = useState<SkuVault>(() => loadVault())
  const [session, setSession] = useState<Session | null>(null)

  const maxReached = session ? 5 : step1Data ? 2 : 1

  function handleStep1Done(data: Step1Output) {
    setStep1Data(data)
    setCurrent(2)
  }

  function rebuild(data: Step1Output, v: SkuVault): Session {
    const c: Record<string, number> = {}
    for (const [sku, e] of Object.entries(v.costs)) c[sku] = (e as { cost: number }).cost
    const reconciled = reconcile(
      data.orders,
      data.incomes,
      c,
      v.packingCost,
      data.hasIncomeFile,
    )
    return { step1: data, reconciled, kpis: computeKpis(reconciled) }
  }

  function handleVaultChange(v: SkuVault) {
    setVault(v)
    if (step1Data) setSession(rebuild(step1Data, v))
  }

  function handleStep2Done() {
    if (step1Data) setSession(rebuild(step1Data, vault))
    setCurrent(3)
  }

  function toggleReviewed(orderId: string, reviewed: boolean) {
    setSession((s) => {
      if (!s) return s
      return {
        ...s,
        reconciled: s.reconciled.map((o) =>
          o.orderId === orderId ? { ...o, reviewed } : o,
        ),
      }
    })
  }

  const steps = STEPS.map((s) => ({
    ...s,
    enabled: s.id <= maxReached,
  }))

  return (
    <div className="min-h-screen">
      <Header />
      <Stepper steps={steps} current={current} onSelect={setCurrent} />
      <main className="mx-auto max-w-7xl px-4 py-6">
        {current === 1 && <Step1 data={step1Data} onDone={handleStep1Done} />}
        {current === 2 && (
          <Step2
            orders={step1Data?.orders ?? []}
            vault={vault}
            onChange={handleVaultChange}
            onDone={handleStep2Done}
          />
        )}
        {current === 3 && session && (
          <Step3
            orders={session.reconciled}
            kpis={session.kpis}
            onDone={() => setCurrent(4)}
          />
        )}
        {current === 4 && session && (
          <Step4 orders={session.reconciled} onToggleReviewed={toggleReviewed} />
        )}
        {current === 5 && session && (
          <Step5 orders={session.reconciled} kpis={session.kpis} vaultPacking={vault.packingCost} />
        )}
      </main>
    </div>
  )
}
