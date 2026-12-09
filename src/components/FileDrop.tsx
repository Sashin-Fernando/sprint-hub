import { useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { cx } from './ui'

export function FileDrop({ onFile, label = 'Drop a CSV file here, or click to choose' }: { onFile: (f: File) => void; label?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => ref.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && ref.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
      className={cx(
        'flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[24px] border-2 border-dashed px-6 py-12 text-center transition',
        over ? 'border-accent bg-accent-soft' : 'border-line bg-sunken/40 hover:bg-sunken/70',
      )}
    >
      <FileSpreadsheet className="size-8 text-accent" />
      <p className="text-[16px]">{label}</p>
      <p className="text-sm text-muted">.csv, first row is the header. Excel: File → Save As → CSV UTF-8.</p>
      <input
        ref={ref}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
    </div>
  )
}
