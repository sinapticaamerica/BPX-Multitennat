import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, GitBranch, Trash2, ChevronRight } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/lib/api'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'

interface IvrMenu {
  id: string
  name: string
  entry_extension: string
  timeout: number
  active: boolean
  node_count: number
}

interface IvrNode {
  id: string
  digit: string
  action: string
  action_target: string
  description: string
}

const schema = z.object({
  name:           z.string().min(2),
  entryExtension: z.string().regex(/^\d{2,6}$/),
  timeout:        z.coerce.number().min(1).max(30),
  maxRetries:     z.coerce.number().min(1).max(5),
})
type FormData = z.infer<typeof schema>

const ACTIONS = ['extension','queue','ivr','voicemail','hangup','playback','transfer']

export default function IvrPage() {
  const qc = useQueryClient()
  const [showForm, setShowForm]   = useState(false)
  const [selected, setSelected]   = useState<IvrMenu | null>(null)
  const [showNode, setShowNode]   = useState(false)

  const { data, isLoading } = useQuery('ivr', () =>
    api.get('/ivr').then(r => r.data.data)
  )

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { timeout: 5, maxRetries: 3 }
  })

  const create = useMutation(
    (d: FormData) => api.post('/ivr', d),
    {
      onSuccess: () => {
        qc.invalidateQueries('ivr')
        setShowForm(false); reset()
        toast.success('IVR creado')
      }
    }
  )

  const remove = useMutation(
    (id: string) => api.delete(`/ivr/${id}`),
    { onSuccess: () => { qc.invalidateQueries('ivr'); toast.success('IVR eliminado') } }
  )

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => setShowForm(true)} className="btn-primary">
          <Plus size={15} /> Nuevo IVR
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12 text-slate-500">Cargando...</div>
      ) : (
        <div className="grid gap-3">
          {(data ?? []).map((m: IvrMenu) => (
            <div key={m.id} className="card p-4 flex items-center justify-between hover:border-brand/30 transition cursor-pointer"
              onClick={() => setSelected(m)}>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-brand/10 flex items-center justify-center">
                  <GitBranch size={16} className="text-brand" />
                </div>
                <div>
                  <p className="font-semibold text-white text-sm">{m.name}</p>
                  <p className="text-xs text-slate-500">
                    Ext. <span className="font-mono text-brand">{m.entry_extension}</span>
                    {' · '}{m.node_count} opciones · timeout {m.timeout}s
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={m.active ? 'active' : 'inactive'} />
                <button onClick={e => {
                  e.stopPropagation()
                  if (confirm(`¿Eliminar IVR "${m.name}"?`)) remove.mutate(m.id)
                }} className="p-1.5 rounded hover:bg-danger/10 text-slate-500 hover:text-danger transition">
                  <Trash2 size={13} />
                </button>
                <ChevronRight size={16} className="text-slate-600" />
              </div>
            </div>
          ))}
          {!data?.length && <p className="text-center text-slate-500 py-8">Sin menús IVR configurados</p>}
        </div>
      )}

      {/* Create modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Nuevo menú IVR" size="sm">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-4">
          <div>
            <label className="label">Nombre</label>
            <input {...register('name')} className="input" placeholder="menu-principal" />
            {errors.name && <p className="text-danger text-xs mt-1">{errors.name.message}</p>}
          </div>
          <div>
            <label className="label">Extensión de entrada</label>
            <input {...register('entryExtension')} className="input" placeholder="200" />
            {errors.entryExtension && <p className="text-danger text-xs mt-1">{errors.entryExtension.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Timeout (s)</label>
              <input {...register('timeout')} type="number" className="input" />
            </div>
            <div>
              <label className="label">Máx. reintentos</label>
              <input {...register('maxRetries')} type="number" className="input" />
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
              {isSubmitting ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Crear'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>

      {/* Detail modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={`IVR: ${selected?.name}`} size="lg">
        {selected && <IvrDetail menu={selected} onClose={() => setSelected(null)} />}
      </Modal>
    </div>
  )
}

function IvrDetail({ menu, onClose }: { menu: IvrMenu; onClose: () => void }) {
  const qc = useQueryClient()
  const [showNodeForm, setShowNodeForm] = useState(false)

  const { data } = useQuery(['ivr', menu.id], () =>
    api.get(`/ivr/${menu.id}`).then(r => r.data.data)
  )

  const nodeSchema = z.object({
    digit:        z.string().regex(/^[0-9*#]$/),
    action:       z.enum(['extension','queue','ivr','voicemail','hangup','playback','transfer'] as const),
    actionTarget: z.string().optional(),
    description:  z.string().optional(),
  })
  type NodeForm = z.infer<typeof nodeSchema>

  const { register: regNode, handleSubmit: subNode, reset: resetNode,
          formState: { errors: nErr, isSubmitting: nSub } } = useForm<NodeForm>({
    resolver: zodResolver(nodeSchema)
  })

  const addNode = useMutation(
    (d: NodeForm) => api.post(`/ivr/${menu.id}/nodes`, d),
    {
      onSuccess: () => {
        qc.invalidateQueries(['ivr', menu.id])
        qc.invalidateQueries('ivr')
        setShowNodeForm(false); resetNode()
        toast.success('Opción añadida')
      }
    }
  )

  const digitLabel: Record<string, string> = {
    '0':'0','1':'1','2':'2','3':'3','4':'4',
    '5':'5','6':'6','7':'7','8':'8','9':'9',
    '*':'*','#':'#'
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 text-center">
        {[
          ['Ext. entrada', menu.entry_extension],
          ['Timeout', menu.timeout + 's'],
          ['Opciones', menu.node_count]
        ].map(([k, v]) => (
          <div key={k as string} className="bg-navy-800/60 rounded-lg p-3">
            <p className="text-[10px] text-slate-500 uppercase tracking-wider">{k}</p>
            <p className="text-sm font-semibold text-white mt-0.5 font-mono">{v}</p>
          </div>
        ))}
      </div>

      {/* Nodes grid — phone keypad style */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="label mb-0">Opciones del menú</p>
          <button onClick={() => setShowNodeForm(true)} className="btn-secondary text-xs py-1.5">
            <Plus size={12} /> Agregar
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(data?.nodes ?? []).map((n: IvrNode) => (
            <div key={n.id} className="bg-navy-800/80 rounded-lg p-3 border border-navy-500/40">
              <div className="text-2xl font-display font-bold text-brand">{digitLabel[n.digit] ?? n.digit}</div>
              <div className="text-xs font-semibold text-white mt-1 capitalize">{n.action}</div>
              {n.action_target && <div className="text-xs text-slate-400 font-mono">{n.action_target}</div>}
              {n.description && <div className="text-[10px] text-slate-500 mt-0.5">{n.description}</div>}
            </div>
          ))}
          {!data?.nodes?.length && (
            <p className="col-span-3 text-center text-slate-500 text-sm py-4">Sin opciones configuradas</p>
          )}
        </div>
      </div>

      <button onClick={onClose} className="btn-secondary w-full justify-center">Cerrar</button>

      <Modal open={showNodeForm} onClose={() => setShowNodeForm(false)} title="Agregar opción" size="sm">
        <form onSubmit={subNode(d => addNode.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Dígito</label>
              <select {...regNode('digit')} className="input">
                {['0','1','2','3','4','5','6','7','8','9','*','#'].map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Acción</label>
              <select {...regNode('action')} className="input">
                {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Destino</label>
            <input {...regNode('actionTarget')} className="input" placeholder="ext. / cola / etc." />
          </div>
          <div>
            <label className="label">Descripción</label>
            <input {...regNode('description')} className="input" placeholder="Ej: Soporte técnico" />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={nSub} className="btn-primary flex-1 justify-center">
              {nSub ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Agregar'}
            </button>
            <button type="button" onClick={() => setShowNodeForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
