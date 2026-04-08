import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, RefreshCw, Key, Trash2, Phone } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '@/lib/api'
import Table from '@/components/ui/Table'
import Modal from '@/components/ui/Modal'
import Pagination from '@/components/ui/Pagination'
import StatusBadge from '@/components/ui/StatusBadge'

interface Extension {
  id: string
  number: string
  caller_id_name: string
  ast_endpoint: string
  active: boolean
  provisioned_at: string | null
  tenant_slug: string
}

const schema = z.object({
  number:       z.string().regex(/^\d{2,6}$/, 'Número de 2-6 dígitos'),
  callerIdName: z.string().min(2, 'Nombre requerido').max(80),
})
type FormData = z.infer<typeof schema>

export default function ExtensionsPage() {
  const qc = useQueryClient()
  const [page, setPage]           = useState(1)
  const [search, setSearch]       = useState('')
  const [showForm, setShowForm]   = useState(false)
  const [newCreds, setNewCreds]   = useState<{ sipPassword: string; vmPassword: string; number: string } | null>(null)

  const { data, isLoading } = useQuery(
    ['extensions', page, search],
    () => api.get('/extensions', { params: { page, limit: 20, search } }).then(r => r.data),
    { keepPreviousData: true }
  )

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema)
  })

  const create = useMutation(
    (d: FormData) => api.post('/extensions', d).then(r => r.data.data),
    {
      onSuccess: (ext) => {
        qc.invalidateQueries('extensions')
        setShowForm(false)
        reset()
        setNewCreds({ sipPassword: ext.sipPassword, vmPassword: ext.vmPassword, number: ext.number })
        toast.success(`Extensión ${ext.number} creada`)
      }
    }
  )

  const rotatePassword = useMutation(
    (id: string) => api.post(`/extensions/${id}/rotate-password`).then(r => r.data.data),
    {
      onSuccess: (data) => {
        toast.success('Nueva contraseña: ' + data.sipPassword)
      }
    }
  )

  const remove = useMutation(
    (id: string) => api.delete(`/extensions/${id}`),
    {
      onSuccess: () => {
        qc.invalidateQueries('extensions')
        toast.success('Extensión eliminada')
      }
    }
  )

  const columns = [
    { key: 'number', header: 'Número', className: 'font-mono font-semibold text-white w-24' },
    { key: 'caller_id_name', header: 'Nombre' },
    { key: 'ast_endpoint', header: 'Endpoint', render: (r: Extension) => (
      <span className="font-mono text-xs text-slate-400">{r.ast_endpoint}</span>
    )},
    { key: 'active', header: 'Estado', render: (r: Extension) => (
      <StatusBadge status={r.active ? 'active' : 'inactive'} />
    )},
    { key: 'actions', header: '', render: (r: Extension) => (
      <div className="flex items-center gap-1 justify-end">
        <button
          onClick={e => { e.stopPropagation(); rotatePassword.mutate(r.id) }}
          className="p-1.5 rounded hover:bg-navy-500/60 text-slate-400 hover:text-warning transition"
          title="Rotar contraseña SIP"
        >
          <Key size={13} />
        </button>
        <button
          onClick={e => {
            e.stopPropagation()
            if (confirm(`¿Eliminar extensión ${r.number}?`)) remove.mutate(r.id)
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
      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className="input pl-8"
            placeholder="Buscar extensión..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
          />
        </div>
        <button onClick={() => setShowForm(true)} className="btn-primary">
          <Plus size={15} /> Nueva extensión
        </button>
      </div>

      {/* Table */}
      <Table<Extension>
        columns={columns}
        data={data?.data ?? []}
        keyField="id"
        loading={isLoading}
        empty="Sin extensiones"
      />
      <Pagination
        page={page}
        pages={data?.pagination?.pages ?? 1}
        total={data?.pagination?.total ?? 0}
        limit={20}
        onChange={setPage}
      />

      {/* Create modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Nueva extensión" size="sm">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-4">
          <div>
            <label className="label">Número</label>
            <input {...register('number')} className="input" placeholder="101" />
            {errors.number && <p className="text-danger text-xs mt-1">{errors.number.message}</p>}
          </div>
          <div>
            <label className="label">Nombre (Caller ID)</label>
            <input {...register('callerIdName')} className="input" placeholder="Juan Pérez" />
            {errors.callerIdName && <p className="text-danger text-xs mt-1">{errors.callerIdName.message}</p>}
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
              {isSubmitting ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Crear extensión'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>

      {/* Credentials modal */}
      <Modal open={!!newCreds} onClose={() => setNewCreds(null)} title="Credenciales SIP" size="sm">
        {newCreds && (
          <div className="space-y-4">
            <div className="rounded-lg bg-success/5 border border-success/20 p-3 text-xs text-success">
              Extensión <strong>{newCreds.number}</strong> provisionada. Guarda estas credenciales, no se mostrarán de nuevo.
            </div>
            <div className="space-y-3">
              <div>
                <label className="label">Contraseña SIP</label>
                <code className="block w-full bg-navy-900 rounded-lg px-3 py-2 text-sm font-mono text-brand border border-navy-500/40 select-all">
                  {newCreds.sipPassword}
                </code>
              </div>
              <div>
                <label className="label">PIN de Voicemail</label>
                <code className="block w-full bg-navy-900 rounded-lg px-3 py-2 text-sm font-mono text-brand border border-navy-500/40 select-all">
                  {newCreds.vmPassword}
                </code>
              </div>
            </div>
            <button onClick={() => setNewCreds(null)} className="btn-primary w-full justify-center">
              Entendido
            </button>
          </div>
        )}
      </Modal>
    </div>
  )
}
