/**
 * Cliente da API do backend (loja pública).
 * A URL do backend vem de NEXT_PUBLIC_API_URL.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'

export interface Product {
  id: string
  name: string
  description: string | null
  price: number
  currency: string
}

export interface Charge {
  transactionId: string
  status: 'pending' | 'completed' | 'failed'
  amount: number
  currency: string
  product: string
  simulated?: boolean
}

export interface ChargeStatus {
  id: string
  amount: number
  currency: string
  status: 'pending' | 'completed' | 'failed'
  description: string | null
  created_at: string
}

export interface AdminProduct {
  id: string
  name: string
  description: string | null
  price: number
  currency: string
  active: boolean
  created_at: string
}

export interface ProductInput {
  name: string
  description?: string | null
  price: number
  currency?: string
  active?: boolean
}

// --- Sessão de admin (token JWT do Supabase, guardado no browser) -----------

const TOKEN_KEY = 'emola_admin_token'

export const session = {
  get: () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY)
}

async function req<T>(path: string, init?: RequestInit, auth = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> || {})
  }
  if (auth) {
    const token = session.get()
    if (!token) throw new Error('Sessão expirada. Inicie sessão novamente.')
    headers.Authorization = `Bearer ${token}`
  }
  const res = await fetch(`${API_URL}${path}`, { ...init, headers })
  const body = await res.json().catch(() => ({}))
  if (res.status === 401 && auth) {
    session.clear()
    throw new Error('Sessão expirada. Inicie sessão novamente.')
  }
  if (!res.ok || body?.success === false) {
    throw new Error(body?.error || `Erro ${res.status}`)
  }
  return body.data as T
}

export const api = {
  // Loja (público)
  listProducts: () => req<Product[]>('/api/products'),
  getProduct: (id: string) => req<Product>(`/api/products/${id}`),
  createCharge: (product_id: string, customer_phone: string) =>
    req<Charge>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ product_id, customer_phone })
    }),
  getChargeStatus: (id: string) => req<ChargeStatus>(`/api/checkout/${id}`),

  // Autenticação (OTP por email)
  requestOtp: (email: string) =>
    req<{ message: string }>('/api/emola/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),
  verifyOtp: async (email: string, otp: string) => {
    const data = await req<{ session?: { access_token: string } }>('/api/emola/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp })
    })
    if (!data.session?.access_token) throw new Error('Sem token na resposta')
    session.set(data.session.access_token)
    return data
  },

  // Admin de produtos (autenticado)
  listMyProducts: () => req<AdminProduct[]>('/api/products/mine', undefined, true),
  createProduct: (p: ProductInput) =>
    req<AdminProduct>('/api/products', { method: 'POST', body: JSON.stringify(p) }, true),
  updateProduct: (id: string, p: Partial<ProductInput>) =>
    req<AdminProduct>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(p) }, true),
  deactivateProduct: (id: string) =>
    req<{ id: string }>(`/api/products/${id}`, { method: 'DELETE' }, true)
}

export function formatMoney(amount: number, currency: string) {
  return `${amount.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}
