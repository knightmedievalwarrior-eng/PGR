import { X, CheckCircle2 } from 'lucide-react'

export function Dropzone({
  label,
  hint,
  accept,
  onFile,
  fileLabel,
  onClear,
  disabled,
}: {
  label: string
  hint: string
  accept: string
  onFile: (f: File) => void
  fileLabel: string | null
  onClear: () => void
  disabled?: boolean
}) {
  return (
    <label
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const f = e.dataTransfer.files[0]
        if (f && !disabled) onFile(f)
      }}
      className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 ${
        disabled ? 'pointer-events-none opacity-60' : ''
      }`}
    >
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      {fileLabel ? (
        <>
          <CheckCircle2 size={28} className="text-emerald-600" />
          <p className="text-sm font-semibold text-slate-800">{label}</p>
          <p className="max-w-full truncate text-xs text-emerald-700">{fileLabel}</p>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-200 hover:text-slate-700"
            onClick={(e) => {
              e.preventDefault()
              onClear()
            }}
          >
            <X size={12} /> ลบไฟล์
          </button>
        </>
      ) : (
        <>
          <svg
            className="h-8 w-8 text-slate-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z"
            />
          </svg>
          <p className="text-sm font-semibold text-slate-700">{label}</p>
          <p className="text-xs text-slate-500">{hint}</p>
        </>
      )}
    </label>
  )
}
