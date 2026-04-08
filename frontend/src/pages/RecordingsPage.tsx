import { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { Play, Download, Trash2, Pause, X } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/lib/api'
import Table from '@/components/ui/Table'
import Pagination from '@/components/ui/Pagination'
import { format } from 'date-fns'

interface Recording {
  id: string
  filename: string
  duration: number
  size_bytes: number
  created_at: string
  src: string
  dst: string
  calldate: string
}

function fmtSec(s: number) {
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2,'0')}`
}

function fmtBytes(b: number) {
  if (b > 1_000_000) return (b / 1_000_000).toFixed(1) + ' MB'
  return (b / 1024).toFixed(0) + ' KB'
}

export default function RecordingsPage() {
  const qc = useQueryClient()
  const [page, setPage]   = useState(1)
  const [playing, setPlaying] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement>(null)

  const { data, isLoading } = useQuery(
    ['recordings', page],
    () => api.get('/recordings', { params: { page, limit: 20 } }).then(r => r.data),
    { keepPreviousData: true }
  )

  const remove = useMutation(
    (id: string) => api.delete(`/recordings/${id}`),
    {
      onSuccess: () => {
        qc.invalidateQueries('recordings')
        toast.success('Grabación eliminada')
      }
    }
  )

  const handlePlay = (id: string) => {
    if (playing === id) {
      audioRef.current?.pause()
      setPlaying(null)
      return
    }
    setPlaying(id)
    if (audioRef.current) {
      audioRef.current.src = `/api/recordings/${id}/stream`
      audioRef.current.play()
    }
  }

  const columns = [
    { key: 'calldate', header: 'Fecha', render: (r: Recording) => (
      <span className="text-xs text-slate-400 font-mono">
        {r.calldate ? format(new Date(r.calldate), 'dd/MM HH:mm') : '—'}
      </span>
    )},
    { key: 'src', header: 'Origen',  render: (r: Recording) => <span className="font-mono text-white">{r.src || '—'}</span> },
    { key: 'dst', header: 'Destino', render: (r: Recording) => <span className="font-mono text-white">{r.dst || '—'}</span> },
    { key: 'duration', header: 'Duración', render: (r: Recording) => (
      <span className="font-mono text-slate-300 text-xs">{fmtSec(r.duration)}</span>
    )},
    { key: 'size_bytes', header: 'Tamaño', render: (r: Recording) => (
      <span className="text-xs text-slate-400">{fmtBytes(r.size_bytes)}</span>
    )},
    { key: 'actions', header: '', render: (r: Recording) => (
      <div className="flex items-center gap-1 justify-end">
        <button
          onClick={() => handlePlay(r.id)}
          className={`p-1.5 rounded transition ${playing === r.id
            ? 'bg-brand/20 text-brand'
            : 'hover:bg-navy-500/60 text-slate-400 hover:text-brand'}`}
          title="Reproducir"
        >
          {playing === r.id ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <a
          href={`/api/recordings/${r.id}/download`}
          className="p-1.5 rounded hover:bg-navy-500/60 text-slate-400 hover:text-white transition"
          title="Descargar"
        >
          <Download size={13} />
        </a>
        <button
          onClick={() => {
            if (confirm('¿Eliminar esta grabación?')) remove.mutate(r.id)
          }}
          className="p-1.5 rounded hover:bg-danger/10 text-slate-400 hover:text-danger transition"
        >
          <Trash2 size={13} />
        </button>
      </div>
    )}
  ]

  return (
    <div className="space-y-4">
      {/* Audio player bar */}
      {playing && (
        <div className="card px-4 py-3 flex items-center gap-3 border-brand/30">
          <div className="flex gap-1">
            {[0,1,2,3].map(i => (
              <span key={i}
                className="w-1 bg-brand rounded-full animate-pulse"
                style={{ height: `${8 + Math.random() * 12}px`, animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </div>
          <audio ref={audioRef} onEnded={() => setPlaying(null)} className="flex-1 h-8" controls />
          <button onClick={() => { audioRef.current?.pause(); setPlaying(null) }}
            className="p-1.5 rounded hover:bg-navy-500/60 text-slate-400">
            <X size={14} />
          </button>
        </div>
      )}
      {!playing && <audio ref={audioRef} className="hidden" />}

      <Table<Recording>
        columns={columns}
        data={data?.data ?? []}
        keyField="id"
        loading={isLoading}
        empty="Sin grabaciones"
      />
      <Pagination
        page={page}
        pages={data?.pagination?.pages ?? 1}
        total={data?.pagination?.total ?? 0}
        limit={20}
        onChange={setPage}
      />
    </div>
  )
}
