import { useState } from 'react'
import { useQuery } from 'react-query'
import { Search, Download, PhoneIncoming, PhoneOutgoing, Phone } from 'lucide-react'
import api from '@/lib/api'
import Table from '@/components/ui/Table'
import Pagination from '@/components/ui/Pagination'
import StatusBadge from '@/components/ui/StatusBadge'
import { format } from 'date-fns'

interface CdrRecord {
  id: string
  calldate: string
  src: string
  dst: string
  duration: number
  billsec: number
  disposition: string
  direction: string
  recording_file: string | null
}

function fmtSec(s: number) {
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${m}:${String(sec).padStart(2,'0')}`
}

export default function CdrPage() {
  const [page, setPage]   = useState(1)
  const [filters, setFilters] = useState({
    src: '', dst: '', disposition: '', direction: '', from: '', to: ''
  })

  const { data, isLoading } = useQuery(
    ['cdr', page, filters],
    () => api.get('/cdr', {
      params: { page, limit: 50, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }
    }).then(r => r.data),
    { keepPreviousData: true }
  )

  const handleExport = (fmt: 'csv' | 'xlsx') => {
    const params = new URLSearchParams({ format: fmt, ...Object.fromEntries(Object.entries(filters).filter(([,v]) => v)) })
    window.open(`/api/cdr/export?${params}`, '_blank')
  }

  const dirIcon = (dir: string) => {
    if (dir === 'inbound')  return <PhoneIncoming size={13} className="text-success" />
    if (dir === 'outbound') return <PhoneOutgoing size={13} className="text-purple-400" />
    return <Phone size={13} className="text-slate-400" />
  }

  const columns = [
    { key: 'calldate', header: 'Fecha', render: (r: CdrRecord) => (
      <span className="text-xs text-slate-400 font-mono">
        {format(new Date(r.calldate), 'dd/MM HH:mm:ss')}
      </span>
    )},
    { key: 'direction', header: '', className: 'w-8', render: (r: CdrRecord) => dirIcon(r.direction) },
    { key: 'src', header: 'Origen',  render: (r: CdrRecord) => <span className="font-mono text-white">{r.src}</span> },
    { key: 'dst', header: 'Destino', render: (r: CdrRecord) => <span className="font-mono text-white">{r.dst}</span> },
    { key: 'billsec', header: 'Duración', render: (r: CdrRecord) => (
      <span className="font-mono text-slate-300">{fmtSec(r.billsec)}</span>
    )},
    { key: 'disposition', header: 'Estado', render: (r: CdrRecord) => (
      <StatusBadge status={r.disposition} dot={false} />
    )},
    { key: 'recording_file', header: 'Rec.', render: (r: CdrRecord) => (
      r.recording_file
        ? <span className="w-1.5 h-1.5 rounded-full bg-brand inline-block" title="Tiene grabación" />
        : null
    )}
  ]

  const stats = data?.stats

  return (
    <div className="space-y-4">
      {/* Stats mini */}
      {stats && (
        <div className="grid grid-cols-3 gap-3">
          {[
            ['Total', stats.today ?? data?.pagination?.total ?? 0],
            ['Contestadas', stats.answered ?? 0],
            ['Tiempo total', fmtSec(stats.totalSeconds ?? 0)]
          ].map(([k, v]) => (
            <div key={k as string} className="card px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-400">{k}</span>
              <span className="font-display text-lg font-bold text-white">{v}</span>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="card p-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input pl-7 text-xs" placeholder="Origen" value={filters.src}
              onChange={e => setFilters(f => ({ ...f, src: e.target.value }))} />
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input pl-7 text-xs" placeholder="Destino" value={filters.dst}
              onChange={e => setFilters(f => ({ ...f, dst: e.target.value }))} />
          </div>
          <select className="input text-xs" value={filters.disposition}
            onChange={e => setFilters(f => ({ ...f, disposition: e.target.value }))}>
            <option value="">Todos los estados</option>
            <option>ANSWERED</option><option>NO ANSWER</option>
            <option>BUSY</option><option>FAILED</option>
          </select>
          <select className="input text-xs" value={filters.direction}
            onChange={e => setFilters(f => ({ ...f, direction: e.target.value }))}>
            <option value="">Todas las dir.</option>
            <option value="inbound">Entrante</option>
            <option value="outbound">Saliente</option>
            <option value="internal">Interna</option>
          </select>
          <input type="date" className="input text-xs" value={filters.from}
            onChange={e => setFilters(f => ({ ...f, from: e.target.value }))} />
          <input type="date" className="input text-xs" value={filters.to}
            onChange={e => setFilters(f => ({ ...f, to: e.target.value }))} />
        </div>
      </div>

      {/* Actions */}
      <div className="flex justify-end gap-2">
        <button onClick={() => handleExport('csv')}  className="btn-secondary text-xs">
          <Download size={13} /> CSV
        </button>
        <button onClick={() => handleExport('xlsx')} className="btn-secondary text-xs">
          <Download size={13} /> Excel
        </button>
      </div>

      <Table<CdrRecord>
        columns={columns}
        data={data?.records ?? []}
        keyField="id"
        loading={isLoading}
        empty="Sin registros"
      />
      <Pagination
        page={page}
        pages={data?.pagination?.pages ?? 1}
        total={data?.pagination?.total ?? 0}
        limit={50}
        onChange={setPage}
      />
    </div>
  )
}
