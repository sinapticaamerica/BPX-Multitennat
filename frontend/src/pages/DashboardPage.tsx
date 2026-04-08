import { useQuery } from 'react-query'
import { useEffect, useState } from 'react'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar
} from 'recharts'
import {
  Phone, PhoneIncoming, PhoneOutgoing, Clock,
  Users, CheckCircle2, TrendingUp, Activity
} from 'lucide-react'
import api from '@/lib/api'
import { wsClient } from '@/lib/ws'
import StatusBadge from '@/components/ui/StatusBadge'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'

interface DashStats {
  extensions: { total: number; active: number }
  calls: {
    today: number; answered: number; inbound: number
    outbound: number; totalSeconds: number; answerRate: number
  }
  queues: { id: string; name: string; strategy: string; members: number }[]
  presence: { online: number; offline: number; busy: number }
  charts: {
    weekly: { day: string; total: number; answered: number }[]
    topExtensions: { extension: string; calls: number; seconds: number }[]
  }
}

function fmtDuration(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export default function DashboardPage() {
  const { data, refetch } = useQuery<DashStats>(
    'dashboard',
    () => api.get('/dashboard').then(r => r.data.data),
    { refetchInterval: 30_000 }
  )

  const [liveActivity, setLiveActivity] = useState<string[]>([])

  useEffect(() => {
    const unsub = wsClient.on('call.new', (d: unknown) => {
      const call = d as { callerIdNum: string; exten: string }
      setLiveActivity(prev => [
        `📞 ${call.callerIdNum} → ${call.exten}`,
        ...prev.slice(0, 9)
      ])
    })
    const unsub2 = wsClient.on('call.hangup', () => refetch())
    return () => { unsub(); unsub2() }
  }, [refetch])

  const stats = data

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Llamadas hoy"
          value={stats?.calls.today ?? '—'}
          icon={<Phone size={18} className="text-brand" />}
          sub={`${stats?.calls.answerRate ?? 0}% contestadas`}
          color="brand"
        />
        <StatCard
          label="Entrantes"
          value={stats?.calls.inbound ?? '—'}
          icon={<PhoneIncoming size={18} className="text-success" />}
          sub="hoy"
          color="success"
        />
        <StatCard
          label="Salientes"
          value={stats?.calls.outbound ?? '—'}
          icon={<PhoneOutgoing size={18} className="text-purple-400" />}
          sub="hoy"
          color="purple"
        />
        <StatCard
          label="Tiempo total"
          value={stats ? fmtDuration(stats.calls.totalSeconds) : '—'}
          icon={<Clock size={18} className="text-warning" />}
          sub="minutos en llamada"
          color="warning"
        />
      </div>

      {/* Second row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly chart */}
        <div className="lg:col-span-2 card p-5">
          <h3 className="font-display text-sm font-semibold text-slate-300 mb-4">
            Llamadas — últimos 7 días
          </h3>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={stats?.charts.weekly ?? []}>
              <defs>
                <linearGradient id="gTotal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#00a3ff" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#00a3ff" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gAnswered" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#00c896" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#00c896" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="day"
                tickFormatter={d => format(new Date(d), 'EEE', { locale: es })}
                tick={{ fill: '#7a94ad', fontSize: 11 }}
                axisLine={false} tickLine={false}
              />
              <YAxis tick={{ fill: '#7a94ad', fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: '#111f30', border: '1px solid #1d3045', borderRadius: 8 }}
                labelStyle={{ color: '#e8f0f8' }}
              />
              <Area type="monotone" dataKey="total"    fill="url(#gTotal)"    stroke="#00a3ff" strokeWidth={2} name="Total" />
              <Area type="monotone" dataKey="answered" fill="url(#gAnswered)" stroke="#00c896" strokeWidth={2} name="Contestadas" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Presence summary */}
        <div className="card p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-300">
            Presencia — extensiones
          </h3>
          <div className="space-y-3">
            <PresenceRow label="En línea" count={stats?.presence.online ?? 0} color="success" />
            <PresenceRow label="Ocupados" count={stats?.presence.busy ?? 0}   color="warning" />
            <PresenceRow label="Offline"  count={stats?.presence.offline ?? 0} color="slate" />
          </div>

          <div className="pt-2 border-t border-navy-500/40">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Extensiones activas</span>
              <span className="text-white font-medium">{stats?.extensions.active ?? 0} / {stats?.extensions.total ?? 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Third row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top extensions */}
        <div className="lg:col-span-2 card p-5">
          <h3 className="font-display text-sm font-semibold text-slate-300 mb-4">
            Top extensiones — hoy
          </h3>
          {stats?.charts.topExtensions.length ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={stats.charts.topExtensions} layout="vertical">
                <XAxis type="number" tick={{ fill: '#7a94ad', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis dataKey="extension" type="category" tick={{ fill: '#7a94ad', fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                <Tooltip
                  contentStyle={{ background: '#111f30', border: '1px solid #1d3045', borderRadius: 8 }}
                  labelStyle={{ color: '#e8f0f8' }}
                />
                <Bar dataKey="calls" fill="#00a3ff" radius={[0, 4, 4, 0]} name="Llamadas" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-slate-500 text-sm text-center py-8">Sin actividad hoy</p>
          )}
        </div>

        {/* Queues + Live */}
        <div className="card p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-300 flex items-center gap-2">
            <Activity size={14} className="text-brand" /> Actividad en vivo
          </h3>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {liveActivity.length ? liveActivity.map((msg, i) => (
              <p key={i} className="text-xs text-slate-400 font-mono">{msg}</p>
            )) : (
              <p className="text-xs text-slate-600">Sin actividad reciente</p>
            )}
          </div>

          <div className="pt-3 border-t border-navy-500/40">
            <p className="text-xs font-semibold text-slate-400 mb-2">Colas activas</p>
            <div className="space-y-1.5">
              {stats?.queues.slice(0, 4).map(q => (
                <div key={q.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{q.name}</span>
                  <span className="text-slate-500">{q.members} agentes</span>
                </div>
              ))}
              {!stats?.queues.length && <p className="text-slate-600 text-xs">Sin colas</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, icon, sub, color }: {
  label: string; value: number | string; icon: React.ReactNode; sub: string; color: string
}) {
  const border = {
    brand: 'border-brand/20', success: 'border-success/20',
    purple: 'border-purple-500/20', warning: 'border-warning/20'
  }[color] || 'border-navy-500/40'

  return (
    <div className={`card p-4 border ${border}`}>
      <div className="flex items-start justify-between mb-3">
        <div className="p-2 rounded-lg bg-navy-800/80">{icon}</div>
        <TrendingUp size={13} className="text-slate-600 mt-1" />
      </div>
      <div className="font-display text-2xl font-bold text-white">{value}</div>
      <div className="text-xs text-slate-400 mt-0.5">{label}</div>
      <div className="text-[11px] text-slate-600 mt-1">{sub}</div>
    </div>
  )
}

function PresenceRow({ label, count, color }: { label: string; count: number; color: string }) {
  const dot = { success: 'bg-success', warning: 'bg-warning', slate: 'bg-slate-500' }[color] || 'bg-slate-500'
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className={`w-2 h-2 rounded-full ${dot}`} />
        <span className="text-xs text-slate-400">{label}</span>
      </div>
      <span className="text-sm font-semibold text-white">{count}</span>
    </div>
  )
}
