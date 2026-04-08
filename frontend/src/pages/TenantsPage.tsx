import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Building2, Search, ChevronRight, Power } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import api from '@/lib/api'
import Modal from '@/components/ui/Modal'
import Pagination from '@/components/ui/Pagination'
import StatusBadge from '@/components/ui/StatusBadge'

interface Tenant {
  id: string
  name: string
  slug: string
  active: boolean
  plan: string
  max_extensions: number
  extension_count: number
  user_count: number
  created_at: string
}

const schema = z.object({
  name:          z.string().min(2).max(120),
  slug:          z.string().regex(/^[a-z0-9_]+$/, 'Solo minúsculas, números y _').max(40),
  sipDomain:     z.string().min(4),
  maxExtensions: z.coerce.number().min(1).default(50),
  plan:          z.enum(['basic','pro','enterprise']),
  adminEmail:    z.string().email(),
  adminPassword: z.string().min(8),
  adminName:     z.string().min(2),
})
type FormData = z.infer<typeof schema>

const planColors: Record<string, string> = {
  basic:      'bg-slate-500/15 text-slate-400',
  pro:        'bg-brand/15 text-brand',
  enterprise: 'bg-accent/15 text-accent',
}

export default function TenantsPage() {
  const qc = useQueryClient()
  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [selected, setSelected] = useState<Tenant | null>(null)

  const { data, isLoading } = useQuery(
    ['tenants', page, search],
    () => api.get('/tenants', { params: { page, limit: 15, search } }).then(r => r.data),
    { keepPreviousData: true }
  )

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { maxExtensions: 50, plan: 'basic' }
  })

  const create = useMutation(
    (d: FormData) => api.post('/tenants', d),
    {
      onSuccess: () => {
        qc.invalidateQueries('tenants')
        setShowForm(false); reset()
        toast.success('Tenant creado')
      }
    }
  )

  const toggleActive = useMutation(
    ({ id, active }: { id: string; active: boolean }) =>
      api.patch(`/tenants/${id}`, { active }),
    { onSuccess: () => qc.invalidateQueries('tenants') }
  )

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input pl-8" placeholder="Buscar tenant..."
            value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} />
        </div>
        <button onClick={() => setShowForm(true)} className="btn-primary">
          <Plus size={15} /> Nuevo tenant
        </button>
      </div>

      {/* Cards grid */}
      {isLoading ? (
        <div className="text-center text-slate-500 py-12">Cargando...</div>
      ) : (
        <div className="grid gap-3">
          {(data?.data ?? []).map((t: Tenant) => (
            <div
              key={t.id}
              className={`card p-4 flex items-center gap-4 cursor-pointer hover:border-brand/30 transition ${!t.active ? 'opacity-60' : ''}`}
              onClick={() => setSelected(t)}
            >
              <div className="w-10 h-10 rounded-xl bg-navy-800/80 flex items-center justify-center flex-shrink-0">
                <Building2 size={18} className="text-brand" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-white">{t.name}</p>
                  <span className={`badge ${planColors[t.plan]}`}>{t.plan}</span>
                  <StatusBadge status={t.active ? 'active' : 'inactive'} />
                </div>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{t.slug}</p>
              </div>

              <div className="hidden md:grid grid-cols-3 gap-6 text-center">
                {[
                  ['Extensiones', `${t.extension_count} / ${t.max_extensions}`],
                  ['Usuarios', t.user_count],
                  ['Creado', format(new Date(t.created_at), 'dd/MM/yy')]
                ].map(([k, v]) => (
                  <div key={k as string}>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wider">{k}</p>
                    <p className="text-sm font-semibold text-white">{v}</p>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 ml-2">
                <button
                  onClick={e => { e.stopPropagation(); toggleActive.mutate({ id: t.id, active: !t.active }) }}
                  className={`p-1.5 rounded transition ${t.active
                    ? 'text-success hover:bg-success/10'
                    : 'text-slate-500 hover:bg-navy-500/60'}`}
                  title={t.active ? 'Desactivar' : 'Activar'}
                >
                  <Power size={14} />
                </button>
                <ChevronRight size={16} className="text-slate-600" />
              </div>
            </div>
          ))}
          {!data?.data?.length && (
            <p className="text-center text-slate-500 py-12">Sin tenants</p>
          )}
        </div>
      )}

      <Pagination
        page={page}
        pages={data?.pagination?.pages ?? 1}
        total={data?.pagination?.total ?? 0}
        limit={15}
        onChange={setPage}
      />

      {/* Create modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title="Nuevo tenant" size="lg">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Nombre de la empresa</label>
              <input {...register('name')} className="input" placeholder="Empresa ABC" />
              {errors.name && <p className="text-danger text-xs mt-1">{errors.name.message}</p>}
            </div>
            <div>
              <label className="label">Slug (identificador único)</label>
              <input {...register('slug')} className="input" placeholder="empresa_abc" />
              {errors.slug && <p className="text-danger text-xs mt-1">{errors.slug.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Dominio SIP</label>
              <input {...register('sipDomain')} className="input" placeholder="empresa-abc.proxy.local" />
              {errors.sipDomain && <p className="text-danger text-xs mt-1">{errors.sipDomain.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Máx. extensiones</label>
                <input {...register('maxExtensions')} type="number" className="input" />
              </div>
              <div>
                <label className="label">Plan</label>
                <select {...register('plan')} className="input">
                  <option value="basic">Basic</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>
            </div>
          </div>

          <div className="border-t border-navy-500/40 pt-4">
            <p className="text-xs font-semibold text-slate-400 mb-3">Administrador del tenant</p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="label">Nombre</label>
                <input {...register('adminName')} className="input" placeholder="Ana García" />
                {errors.adminName && <p className="text-danger text-xs mt-1">{errors.adminName.message}</p>}
              </div>
              <div>
                <label className="label">Email</label>
                <input {...register('adminEmail')} type="email" className="input" placeholder="admin@empresa.com" />
                {errors.adminEmail && <p className="text-danger text-xs mt-1">{errors.adminEmail.message}</p>}
              </div>
              <div>
                <label className="label">Contraseña</label>
                <input {...register('adminPassword')} type="password" className="input" placeholder="••••••••" />
                {errors.adminPassword && <p className="text-danger text-xs mt-1">{errors.adminPassword.message}</p>}
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
              {isSubmitting ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Crear tenant'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>

      {/* Detail modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.name ?? ''}>
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Slug', selected.slug],
                ['Plan', selected.plan],
                ['Extensiones', `${selected.extension_count} / ${selected.max_extensions}`],
                ['Usuarios', selected.user_count],
              ].map(([k, v]) => (
                <div key={k as string} className="bg-navy-800/60 rounded-lg p-3">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider">{k}</p>
                  <p className="text-sm font-semibold text-white mt-0.5 font-mono">{v}</p>
                </div>
              ))}
            </div>
            <button onClick={() => setSelected(null)} className="btn-secondary w-full justify-center">Cerrar</button>
          </div>
        )}
      </Modal>
    </div>
  )
}
