import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from 'react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2, UserCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { format } from 'date-fns'
import api from '@/lib/api'
import Table from '@/components/ui/Table'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'

interface User {
  id: string
  email: string
  first_name: string
  last_name: string
  role: string
  active: boolean
  last_login: string | null
}

const schema = z.object({
  email:     z.string().email(),
  password:  z.string().min(8, 'Mínimo 8 caracteres'),
  firstName: z.string().min(1),
  lastName:  z.string().optional(),
  role:      z.enum(['admin_tenant','user'])
})
type FormData = z.infer<typeof schema>

export default function UsersPage() {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)

  const { data, isLoading } = useQuery('users', () =>
    api.get('/users').then(r => r.data.data)
  )

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'user' }
  })

  const create = useMutation(
    (d: FormData) => api.post('/users', d),
    {
      onSuccess: () => {
        qc.invalidateQueries('users')
        setShowForm(false); reset()
        toast.success('Usuario creado')
      }
    }
  )

  const toggle = useMutation(
    ({ id, active }: { id: string; active: boolean }) =>
      api.patch(`/users/${id}`, { active }),
    { onSuccess: () => qc.invalidateQueries('users') }
  )

  const remove = useMutation(
    (id: string) => api.delete(`/users/${id}`),
    {
      onSuccess: () => {
        qc.invalidateQueries('users')
        toast.success('Usuario desactivado')
      }
    }
  )

  const roleColors: Record<string, string> = {
    superadmin:    'bg-accent/15 text-accent',
    admin_tenant:  'bg-brand/15 text-brand',
    user:          'bg-slate-500/15 text-slate-400',
  }

  const columns = [
    { key: 'name', header: 'Nombre', render: (r: User) => (
      <div>
        <p className="font-medium text-white">{r.first_name} {r.last_name}</p>
        <p className="text-xs text-slate-500">{r.email}</p>
      </div>
    )},
    { key: 'role', header: 'Rol', render: (r: User) => (
      <span className={`badge ${roleColors[r.role] || 'bg-slate-500/15 text-slate-400'}`}>
        {r.role.replace('_', ' ')}
      </span>
    )},
    { key: 'active', header: 'Estado', render: (r: User) => (
      <StatusBadge status={r.active ? 'active' : 'inactive'} />
    )},
    { key: 'last_login', header: 'Último acceso', render: (r: User) => (
      <span className="text-xs text-slate-400">
        {r.last_login ? format(new Date(r.last_login), 'dd/MM/yy HH:mm') : 'Nunca'}
      </span>
    )},
    { key: 'actions', header: '', render: (r: User) => (
      <div className="flex items-center gap-1 justify-end">
        <button
          onClick={e => { e.stopPropagation(); toggle.mutate({ id: r.id, active: !r.active }) }}
          className={`p-1.5 rounded transition ${r.active
            ? 'text-success hover:bg-success/10'
            : 'text-slate-500 hover:bg-navy-500/60'}`}
          title={r.active ? 'Desactivar' : 'Activar'}
        >
          <UserCheck size={13} />
        </button>
        <button
          onClick={e => { e.stopPropagation(); if (confirm('¿Eliminar usuario?')) remove.mutate(r.id) }}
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
          <Plus size={15} /> Nuevo usuario
        </button>
      </div>

      <Table<User>
        columns={columns}
        data={data ?? []}
        keyField="id"
        loading={isLoading}
        empty="Sin usuarios"
      />

      <Modal open={showForm} onClose={() => setShowForm(false)} title="Nuevo usuario" size="sm">
        <form onSubmit={handleSubmit(d => create.mutate(d))} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Nombre</label>
              <input {...register('firstName')} className="input" placeholder="Juan" />
              {errors.firstName && <p className="text-danger text-xs mt-1">{errors.firstName.message}</p>}
            </div>
            <div>
              <label className="label">Apellido</label>
              <input {...register('lastName')} className="input" placeholder="Pérez" />
            </div>
          </div>
          <div>
            <label className="label">Email</label>
            <input {...register('email')} type="email" className="input" placeholder="juan@empresa.com" />
            {errors.email && <p className="text-danger text-xs mt-1">{errors.email.message}</p>}
          </div>
          <div>
            <label className="label">Contraseña</label>
            <input {...register('password')} type="password" className="input" placeholder="••••••••" />
            {errors.password && <p className="text-danger text-xs mt-1">{errors.password.message}</p>}
          </div>
          <div>
            <label className="label">Rol</label>
            <select {...register('role')} className="input">
              <option value="user">Usuario</option>
              <option value="admin_tenant">Admin de tenant</option>
            </select>
          </div>
          <div className="flex gap-2 pt-1">
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
              {isSubmitting ? <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" /> : 'Crear usuario'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">Cancelar</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
