import { ChevronLeft, ChevronRight } from 'lucide-react'

interface Props {
  page:     number
  pages:    number
  total:    number
  limit:    number
  onChange: (p: number) => void
}

export default function Pagination({ page, pages, total, limit, onChange }: Props) {
  if (pages <= 1) return null

  const from = (page - 1) * limit + 1
  const to   = Math.min(page * limit, total)

  return (
    <div className="flex items-center justify-between mt-4 text-sm text-slate-400">
      <span>{from}–{to} de {total}</span>

      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page === 1}
          className="p-1.5 rounded hover:bg-navy-600 disabled:opacity-30 transition"
        >
          <ChevronLeft size={15} />
        </button>

        {Array.from({ length: Math.min(pages, 7) }, (_, i) => {
          const p = pages <= 7 ? i + 1 : i + Math.max(1, page - 3)
          if (p > pages) return null
          return (
            <button
              key={p}
              onClick={() => onChange(p)}
              className={`w-7 h-7 rounded text-xs font-medium transition ${
                p === page
                  ? 'bg-brand text-white'
                  : 'hover:bg-navy-600 text-slate-400'
              }`}
            >
              {p}
            </button>
          )
        })}

        <button
          onClick={() => onChange(page + 1)}
          disabled={page === pages}
          className="p-1.5 rounded hover:bg-navy-600 disabled:opacity-30 transition"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  )
}
