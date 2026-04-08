import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Users, Trash2, ChevronRight } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/lib/api'
import Modal from '@/components/ui/Modal'
import Table from '@/components/ui/Table'

interface Queue {
  id: string
  name: string
  strategy: string
  timeout: number
  active: boolean
  member_count: number
}

const schema = z.object({
  name:     z.string().regex(/^[a-z0-9_-]+$/i, 'Solo letras, números y guiones'),
  strategy: z.enum(['ringall','leastrecent','fewestcalls','random','rrmemory']),
  timeout:  z.coerce.number().min(5).max(300),
  wrapuptime: z.coerce.number().min(0).max(120),
})
type FormData = z.infer<typeof schema>

export default function QueuesPage() {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<Queue | null>(null)

  const { data, isLoading } = useQuery(
    'queues',
    () => api.get('/queues').then(r => r.data.data)
  )

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { strategy: 'ringall', timeout: 20, wrapuptime: 0 }
  })

  const create = useMutation(
    (d: FormData) => api.post('/queues', d),
    {
      onSuccess: () => {
        qc.invalidateQueries('queues')
        setShowForm(false)
        reset()
        toast.success('Cola creada')
      }
    }
  )

  const remove = useMutation(
    (id: string) => api.delete(`/queues/${id}`),
    {
      onSuccess: () => {
        qc.invalidateQueries('queues')
        toast.success('Cola eliminada')
      }
    }
  )

  const columns = [
    { key: 'name', header: 'Nombre', render: (r: Queue) => (
      <span className="font-semibold text-white">{r.name}</span>
    )},
    { key: 'strategy', header: 'Estrategia', render: (r: Queue) => (
      <span className="font-mono text-xs text-brand">{r.strategy}</span>
    )},
    { key: 'timeout', header: 'Timeout', render: (r: Queue) => (
      <span className="text-slate-400">{r.timeout}s</span>
    )},
    { key: 'member_count', header: 'Agentes', render: (r: Queue) => (
      <span className="badge bg-navy-500/40 text-slate-300">
        <Users size={11} /> {r.member_count}
      </span>
    )},
    { key: 'actions', header: '', render: (r: Queue) => (
      <div className="flex items-center gap-1 justify-end">
        <button
          onClick={e => { e.stopPropagation(); setSelected(r) }}
          className="p-1.5 rounded hover:bg-navy-500/60 text-slate-400 hover:text-white transition"
        >
          <ChevronRight size={14} />
        </button>
        <button
          onClick={e => {
            e.stopPropagation()
            if (confirm(`¿Eliminar cola "${r.name}"?`)) remove.mutate(r.id)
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
      <div className="flex justify-end">
        <button onClick={() => setShowForm(true)} className="btn-primary">
          <Plus size={15} /> Nueva cola
        </button>
      </div>

      <Table<Queue>
        columns={columns}
        data={data ?? []}
        keyField="id"
        loading={isLoading}
        empty="Sin colas configuradas"
        onRowClick={setSelected}
      />

      {/* Create modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Nueva cola" size="sm">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-4">
          <div>
            <label className="label">Nombre</label>
            <input {...register('name')} className="input" placeholder="soporte" />
            {errors.name && <p className="text-danger text-xs mt-1">{errors.name.message}</p>}
          </div>
          <div>
            <label className="label">Estrategia</label>
            <select {...register('strategy')} className="input">
              <option value="ringall">Ring All — todos suenan</option>
              <option value="leastrecent">Least Recent — menos reciente</option>
              <option value="fewestcalls">Fewest Calls — menos llamadas</option>
              <option value="random">Random — aleatorio</option>
              <option value="rrmemory">Round Robin — rotación</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Timeout (s)</label>
              <input {...register('timeout')} type="number" className="input" />
            </div>
            <div>
              <label className="label">Wrapup (s)</label>
              <input {...register('wrapuptime')} type="number" className="input" />
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
              {isSubmitting ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Crear cola'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>

      {/* Detail modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Cola: ${selected?.name}`}>
        {selected && <QueueDetail queue={selected} onClose={() => setSelected(null)} />}
      </Modal>
    </div>
  )
}

function QueueDetail({ queue, onClose }: { queue: Queue; onClose: () => void }) {
  const { data } = useQuery(
    ['queue', queue.id],
    () => api.get(`/queues/${queue.id}`).then(r => r.data.data)
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          ['Estrategia', queue.strategy],
          ['Agentes', queue.member_count],
          ['Timeout', queue.timeout + 's']
        ].map(([k, v]) => (
          <div key={k as string} className="bg-navy-800/60 rounded-lg p-3">
            <p className="text-[10px] text-slate-500 uppercase tracking-wider">{k}</p>
            <p className="text-sm font-semibold text-white mt-0.5">{v}</p>
          </div>
        ))}
      </div>

      <div>
        <p className="label">Agentes asignados</p>
        <div className="space-y-1">
          {data?.members?.map((m: { id: string; number: string; name: string; penalty: number }) => (
            <div key={m.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-navy-800/60 text-sm">
              <span className="text-white font-mono">{m.number}</span>
              <span className="text-slate-400">{m.name}</span>
              <span className="text-xs text-slate-600">penalidad: {m.penalty}</span>
            </div>
          ))}
          {!data?.members?.length && <p className="text-slate-500 text-sm">Sin agentes</p>}
        </div>
      </div>

      <button onClick={onClose} className="btn-secondary w-full justify-center">Cerrar</button>
    </div>
  )
}
