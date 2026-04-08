/**
 * Modal de configuración del softphone.
 * Permite conectar con credenciales SIP de la extensión asignada.
 */
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useQuery } from 'react-query'
import Modal from '@/components/ui/Modal'
import { useSoftphoneStore } from '@/stores/softphone'
import { useAuthStore } from '@/stores/auth'
import api from '@/lib/api'

const schema = z.object({
  extension:   z.string().min(2),
  sipPassword: z.string().min(4),
  wsUrl:       z.string().url(),
  realm:       z.string().min(2),
})
type FormData = z.infer<typeof schema>

interface Props {
  open:    boolean
  onClose: () => void
}

export default function SoftphoneSetup({ open, onClose }: Props) {
  const { connect, disconnect, status } = useSoftphoneStore()
  const user = useAuthStore(s => s.user)

  const wsDefault  = `wss://${window.location.host}/ws-sip`
  const realmDefault = import.meta.env.VITE_SIP_REALM || 'pbx.local'

  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      wsUrl: wsDefault,
      realm: realmDefault,
    }
  })

  // Cargar extensiones del tenant para autocompletar
  const { data: extensions } = useQuery(
    'extensions-setup',
    () => api.get('/extensions', { params: { limit: 100 } }).then(r => r.data.data),
    { enabled: open }
  )

  const onSubmit = (data: FormData) => {
    connect(
      data.extension,
      data.sipPassword,
      data.wsUrl,
      data.realm,
      user?.email ?? data.extension
    )
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Configurar Softphone SIP" size="sm">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="label">Extensión</label>
          <select
            className="input"
            onChange={e => {
              const ext = extensions?.find((x: { number: string }) => x.number === e.target.value)
              if (ext) setValue('extension', ext.number)
            }}
            defaultValue=""
          >
            <option value="" disabled>Seleccionar extensión...</option>
            {extensions?.map((e: { id: string; number: string; caller_id_name: string }) => (
              <option key={e.id} value={e.number}>
                {e.number} — {e.caller_id_name}
              </option>
            ))}
          </select>
          <input {...register('extension')} className="input mt-1" placeholder="101 (o escribe manualmente)" />
          {errors.extension && <p className="text-danger text-xs mt-1">{errors.extension.message}</p>}
        </div>

        <div>
          <label className="label">Contraseña SIP</label>
          <input {...register('sipPassword')} type="password" className="input" placeholder="••••••••••••" />
          <p className="text-[11px] text-slate-500 mt-1">
            La contraseña SIP se obtiene al crear la extensión o al rotar credenciales.
          </p>
          {errors.sipPassword && <p className="text-danger text-xs mt-1">{errors.sipPassword.message}</p>}
        </div>

        <div>
          <label className="label">WebSocket SIP URL</label>
          <input {...register('wsUrl')} className="input" placeholder="wss://pbx.dominio.com:8089/ws" />
          {errors.wsUrl && <p className="text-danger text-xs mt-1">{errors.wsUrl.message}</p>}
        </div>

        <div>
          <label className="label">Realm SIP</label>
          <input {...register('realm')} className="input" placeholder="pbx.local" />
          {errors.realm && <p className="text-danger text-xs mt-1">{errors.realm.message}</p>}
        </div>

        {/* Estado actual */}
        {status !== 'disconnected' && (
          <div className="rounded-lg bg-navy-800/80 border border-navy-500/40 px-3 py-2 flex items-center justify-between">
            <span className="text-xs text-slate-400">Estado actual: <strong className="text-white">{status}</strong></span>
            <button type="button" onClick={disconnect}
              className="text-xs text-danger hover:underline">
              Desconectar
            </button>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">
            Conectar
          </button>
          <button type="button" onClick={onClose} className="btn-secondary">Cancelar</button>
        </div>
      </form>
    </Modal>
  )
}
