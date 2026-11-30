import { Eye, EyeOff } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '../../lib/cn.ts'
import { holdScroll, isLikelyFocusScrollJump, snapshotScroll, type ScrollSnapshot } from '../../lib/keepScroll.ts'

export function Card({
  id,
  className,
  children,
}: {
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      id={id}
      className={cn(
        'rounded-2xl border border-navy-950/8 bg-white/92 shadow-[0_20px_48px_-30px_rgba(7,16,31,0.4)]',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function Badge({
  children,
  tone = 'slate',
  className,
}: {
  children: ReactNode
  tone?: 'slate' | 'navy' | 'green' | 'blue' | 'amber' | 'red'
  className?: string
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    navy: 'bg-navy-950/8 text-navy-900',
    green: 'bg-emerald-50 text-emerald-700',
    blue: 'bg-blue-50 text-blue-700',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-700',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export function Chip({
  children,
  active,
  onClick,
}: {
  children: ReactNode
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed',
        active
          ? 'border-coral-600 bg-coral-600 text-white'
          : 'border-slate-200 bg-white text-slate-700 hover:border-coral-600 hover:text-coral-700',
      )}
    >
      {children}
    </button>
  )
}

export function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-800">
      {children}
    </label>
  )
}

const fieldClass =
  'h-11 rounded-xl border border-navy-950/12 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-coral-500 focus:ring-2 focus:ring-coral-100 disabled:bg-slate-50'

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldClass, 'w-full', props.className)} />
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false)
  const { className, type: _type, ...rest } = props
  return (
    <div className="relative">
      <input
        {...rest}
        type={visible ? 'text' : 'password'}
        className={cn(fieldClass, 'w-full pr-11', className)}
      />
      <button
        type="button"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-navy-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950"
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  )
}

export function SelectInput({
  onChange,
  onFocus,
  onBlur,
  onPointerDown,
  onKeyDown,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const place = useRef<ScrollSnapshot | null>(null)
  const focused = useRef(false)

  function remember(select: HTMLSelectElement) {
    place.current = snapshotScroll(select)
  }

  function putBack() {
    if (place.current) holdScroll(place.current)
  }

  useEffect(() => {
    function onScroll() {
      if (!focused.current || !place.current) return
      if (!isLikelyFocusScrollJump(place.current)) place.current = null
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', onScroll, { capture: true })
  }, [])

  return (
    <select
      {...rest}
      className={cn(fieldClass, 'overflow-anchor-none', className?.includes('w-') ? '' : 'w-full', className)}
      onPointerDown={(event) => {
        remember(event.currentTarget)
        onPointerDown?.(event)
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
          remember(event.currentTarget)
        }
        onKeyDown?.(event)
      }}
      onFocus={(event) => {
        focused.current = true
        if (!place.current) remember(event.currentTarget)
        onFocus?.(event)
      }}
      onChange={(event) => {
        onChange?.(event)
        putBack()
      }}
      onBlur={(event) => {
        focused.current = false
        if (place.current && isLikelyFocusScrollJump(place.current)) putBack()
        place.current = null
        onBlur?.(event)
      }}
    />
  )
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'min-h-28 w-full rounded-xl border border-navy-950/12 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-coral-500 focus:ring-2 focus:ring-coral-100',
        props.className,
      )}
    />
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-navy-950/15 bg-white/80 px-6 py-16 text-center">
      <h3 className="text-lg font-semibold text-navy-950">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{body}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  body,
  onRetry,
}: {
  title?: string
  body: string
  onRetry?: () => void
}) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center">
      <h3 className="text-lg font-semibold text-red-800">{title}</h3>
      <p className="mt-2 text-sm text-red-700">{body}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-4 text-sm font-semibold text-red-800 underline">
          Try again
        </button>
      ) : null}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-slate-200', className)} />
}

export function PageHeader({
  title,
  subtitle,
  actions,
  inverted = false,
  className,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  inverted?: boolean
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div>
        <h1
          className={cn(
            'text-2xl font-semibold tracking-tight sm:text-3xl',
            inverted ? 'text-white' : 'text-navy-950',
          )}
        >
          {title}
        </h1>
        {subtitle ? (
          <p className={cn('mt-2 max-w-2xl text-sm', inverted ? 'text-slate-300' : 'text-slate-600')}>{subtitle}</p>
        ) : null}
      </div>
      {actions}
    </div>
  )
}
