import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import api from '@/lib/api'

export interface AuthUser {
  id: string
  email: string
  role: 'superadmin' | 'admin_tenant' | 'user'
  tenantId: string | null
  tenantSlug: string | null
}

interface AuthState {
  token: string | null
  user: AuthUser | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: AuthUser) => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,

      login: async (email, password) => {
        const { data } = await api.post('/auth/login', { email, password })
        const { token, user } = data.data
        set({ token, user })
        api.defaults.headers.common['Authorization'] = `Bearer ${token}`
      },

      logout: async () => {
        try {
          await api.post('/auth/logout')
        } catch { /* ignorar */ }
        delete api.defaults.headers.common['Authorization']
        set({ token: null, user: null })
      },

      setUser: (user) => set({ user })
    }),
    {
      name: 'pbx-auth',
      onRehydrateStorage: () => (state) => {
        if (state?.token) {
          api.defaults.headers.common['Authorization'] = `Bearer ${state.token}`
        }
      }
    }
  )
)
