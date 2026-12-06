import { Check } from 'lucide-react'

export interface StepDef {
  id: number
  title: string
  enabled: boolean
}

export default function Stepper({
  steps,
  current,
  onSelect,
}: {
  steps: StepDef[]
  current: number
  onSelect: (id: number) => void
}) {
  return (
    <nav className="border-b border-slate-200 bg-white">
      <ol className="mx-auto flex max-w-7xl flex-col gap-1 overflow-x-auto px-4 py-3 md:flex-row md:items-center md:gap-2">
        {steps.map((s, i) => {
          const done = s.id < current
          const active = s.id === current
          return (
            <li key={s.id} className="flex items-center flex-shrink-0">
              <button
                type="button"
                disabled={!s.enabled}
                onClick={() => s.enabled && onSelect(s.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : done
                      ? 'text-emerald-700 hover:bg-emerald-50'
                      : s.enabled
                        ? 'text-slate-600 hover:bg-slate-100'
                        : 'cursor-not-allowed text-slate-300'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    active
                      ? 'bg-white text-emerald-700'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : s.enabled
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-slate-100 text-slate-300'
                  }`}
                >
                  {done ? <Check size={14} /> : s.id}
                </span>
                <span className="whitespace-nowrap">{s.title}</span>
              </button>
              {i < steps.length - 1 && (
                <span className="mx-1 hidden h-px w-6 bg-slate-300 md:block" />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
