import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { Link } from 'react-router'

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-[var(--radius-card)] bg-surface p-6 shadow-[0_1px_0_rgba(20,17,16,0.03)] md:p-7', className)}>
      {children}
    </section>
  )
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[17px] font-medium">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-3 text-[15px] text-muted">{eyebrow}</p>}
        <h1 className="display text-5xl md:text-[64px]">{title}</h1>
        {description && <p className="mt-4 max-w-3xl text-[17px] text-ink-2">{description}</p>}
      </div>
      {action}
    </header>
  )
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger'
export function Button({
  variant = 'primary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
        variant === 'primary' && 'bg-invert text-invert-ink shadow-[0_8px_20px_-10px_rgba(20,17,16,0.6)] hover:opacity-90',
        variant === 'accent' && 'bg-accent text-white hover:opacity-90',
        variant === 'secondary' && 'bg-sunken text-ink hover:brightness-95',
        variant === 'ghost' && 'text-ink hover:bg-sunken',
        variant === 'danger' && 'bg-bad-soft text-bad hover:brightness-95',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-2 block text-[15px] text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-sm text-muted">{hint}</span>}
    </label>
  )
}

const controlCls =
  'h-[52px] w-full rounded-[22px] border border-transparent bg-sunken px-5 text-[16px] text-ink placeholder:text-muted outline-none transition focus:border-ink/25 focus:bg-surface'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx(controlCls, className)} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...rest}
      className={cx(
        controlCls,
        'appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%237a726b%27 stroke-width=%272.5%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")] bg-[position:right_20px_center] bg-no-repeat pr-12',
        className,
      )}
    >
      {children}
    </select>
  )
}

/** Segmented pill control */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  size?: 'sm' | 'md'
}) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-full bg-sunken p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-full font-medium transition',
            size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-[15px]',
            value === o.value ? 'bg-invert text-invert-ink' : 'text-ink-2 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function IdChip({ uid }: { uid: string }) {
  return (
    <span className="inline-flex items-center overflow-hidden rounded-md border border-line bg-sunken/60 font-mono text-[13px]">
      <span className="h-6 w-1 bg-accent" />
      <span className="px-2">{uid}</span>
    </span>
  )
}

type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad'
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium',
        tone === 'neutral' && 'bg-sunken text-ink-2',
        tone === 'accent' && 'bg-accent-soft text-accent',
        tone === 'good' && 'bg-good-soft text-good',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'bad' && 'bg-bad-soft text-bad',
      )}
    >
      {children}
    </span>
  )
}

export function Stat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: boolean }) {
  return (
    <div className={cx('rounded-[24px] p-5', accent ? 'bg-accent text-white' : 'bg-surface')}>
      <div className={cx('flex items-center gap-2 text-[15px]', accent ? 'text-white/85' : 'text-ink-2')}>
        {!accent && <span className="size-2 rounded-full bg-accent" />}
        {label}
      </div>
      <div className="display tabular mt-4 text-[44px]">{value}</div>
      {sub && <div className={cx('mt-2 text-sm', accent ? 'text-white/80' : 'text-muted')}>{sub}</div>}
    </div>
  )
}

export function Spinner() {
  return <span className="inline-block size-6 animate-spin rounded-full border-2 border-line border-t-accent" aria-label="Loading" />
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[22px] border border-dashed border-line px-6 py-10 text-center text-muted">{children}</div>
}

export function Alert({ tone = 'bad', children }: { tone?: 'bad' | 'good' | 'warn'; children: ReactNode }) {
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      className={cx(
        'rounded-[18px] px-4 py-3 text-[15px]',
        tone === 'bad' && 'bg-bad-soft text-bad',
        tone === 'good' && 'bg-good-soft text-good',
        tone === 'warn' && 'bg-warn-soft text-warn',
      )}
    >
      {children}
    </div>
  )
}

export function AthleteLink({ uid, name }: { uid: string; name: string }) {
  return (
    <Link to={`/athletes/${uid}`} className="font-medium hover:text-accent hover:underline">
      {name}
    </Link>
  )
}

/** Table wrapper with the app's quiet styling */
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-[15px] [&_td]:border-t [&_td]:border-line [&_td]:px-2 [&_td]:py-3 [&_th]:px-2 [&_th]:pb-3 [&_th]:text-[13px] [&_th]:font-normal [&_th]:text-muted">
        {children}
      </table>
    </div>
  )
}
