import clsx from 'clsx'

interface Props {
  status: string
  dot?: boolean
}

const map: Record<string, string> = {
  online:    'bg-success/15 text-success',
  offline:   'bg-slate-500/15 text-slate-400',
  busy:      'bg-warning/15 text-warning',
  active:    'bg-success/15 text-success',
  inactive:  'bg-slate-500/15 text-slate-400',
  ANSWERED:  'bg-success/15 text-success',
  'NO ANSWER': 'bg-warning/15 text-warning',
  BUSY:      'bg-accent/15 text-accent',
  FAILED:    'bg-danger/15 text-danger',
  inbound:   'bg-brand/15 text-brand',
  outbound:  'bg-purple-500/15 text-purple-400',
  internal:  'bg-slate-500/15 text-slate-400',
}

export default function StatusBadge({ status, dot = true }: Props) {
  const cls = map[status] || 'bg-slate-500/15 text-slate-400'
  return (
    <span className={clsx('badge', cls)}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse-dot" />}
      {status}
    </span>
  )
}
