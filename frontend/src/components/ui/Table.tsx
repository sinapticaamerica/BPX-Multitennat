import { ReactNode } from 'react'
import clsx from 'clsx'

interface Column<T> {
  key:    string
  header: string
  render?: (row: T) => ReactNode
  className?: string
}

interface Props<T> {
  columns:  Column<T>[]
  data:     T[]
  keyField: keyof T
  loading?: boolean
  empty?:   string
  onRowClick?: (row: T) => void
}

export default function Table<T>({
  columns, data, keyField, loading, empty = 'Sin resultados', onRowClick
}: Props<T>) {
  return (
    <div className="overflow-x-auto rounded-xl border border-navy-500/40">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-navy-500/40 bg-navy-800/60">
            {columns.map(col => (
              <th
                key={col.key}
                className={clsx(
                  'px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider',
                  col.className
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                <div className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 rounded-full border-2 border-brand border-t-transparent animate-spin" />
                  Cargando...
                </div>
              </td>
            </tr>
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                {empty}
              </td>
            </tr>
          ) : (
            data.map(row => (
              <tr
                key={String(row[keyField])}
                onClick={() => onRowClick?.(row)}
                className={clsx(
                  'border-b border-navy-600/30 table-row-hover',
                  onRowClick && 'cursor-pointer'
                )}
              >
                {columns.map(col => (
                  <td
                    key={col.key}
                    className={clsx('px-4 py-3 text-slate-300', col.className)}
                  >
                    {col.render ? col.render(row) : String((row as Record<string, unknown>)[col.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
