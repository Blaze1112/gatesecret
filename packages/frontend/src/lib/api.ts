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

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body?.success === false) {
    throw new Error(body?.error || `Erro ${res.status}`)
  }
  return body.data as T
}

export const api = {
  listProducts: () => req<Product[]>('/api/products'),
  getProduct: (id: string) => req<Product>(`/api/products/${id}`),
  createCharge: (product_id: string, customer_phone: string) =>
    req<Charge>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({ product_id, customer_phone })
    }),
  getChargeStatus: (id: string) => req<ChargeStatus>(`/api/checkout/${id}`)
}

export function formatMoney(amount: number, currency: string) {
  return `${amount.toLocaleString('pt-MZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}
