import axios from 'axios'
import toast from 'react-hot-toast'

const api = axios.create({
  baseURL: '/api',
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' }
})

// Response interceptor — manejo global de errores
api.interceptors.response.use(
  res => res,
  err => {
    const status  = err.response?.status
    const message = err.response?.data?.error || err.message

    if (status === 401 || (status === 403 && message?.includes('Token'))) {
      // Token expirado → limpiar sesión
      localStorage.removeItem('pbx-auth')
      delete api.defaults.headers.common['Authorization']
      window.location.href = '/login'
      return Promise.reject(err)
    }

    if (status !== 404) {
      toast.error(message || 'Error de conexión')
    }

    return Promise.reject(err)
  }
)

export default api
