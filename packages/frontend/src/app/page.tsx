'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, formatMoney, type Product } from '@/lib/api'

export default function Home() {
  const [products, setProducts] = useState<Product[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.listProducts()
      .then(setProducts)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '2.5rem 1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1 style={{ marginBottom: 4 }}>Loja eMola</h1>
        <Link href="/admin" style={{ fontSize: 14 }}>Administração</Link>
      </div>
      <p style={{ color: '#666', marginTop: 0 }}>
        Escolha um produto. Vê o preço antes de pagar e aprova no seu telemóvel.
      </p>

      {loading && <p>A carregar produtos…</p>}
      {error && <p style={{ color: '#b00020' }}>Não foi possível carregar os produtos: {error}</p>}
      {!loading && !error && products.length === 0 && <p>Ainda não há produtos.</p>}

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>
        {products.map((p) => (
          <li key={p.id}>
            <Link
              href={`/checkout?id=${p.id}`}
              style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                gap: 16, padding: '1rem 1.25rem', border: '1px solid #e2e2e2',
                borderRadius: 12, textDecoration: 'none', color: 'inherit'
              }}
            >
              <span>
                <strong style={{ display: 'block' }}>{p.name}</strong>
                {p.description && <span style={{ color: '#666', fontSize: 14 }}>{p.description}</span>}
              </span>
              <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                {formatMoney(p.price, p.currency)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
