'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, formatMoney, type Product, type Charge } from '@/lib/api'

function CheckoutInner() {
  const params = useSearchParams()
  const id = params.get('id')

  const [product, setProduct] = useState<Product | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [charge, setCharge] = useState<Charge | null>(null)
  const [status, setStatus] = useState<'pending' | 'completed' | 'failed' | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (!id) { setLoadError('Produto não indicado'); return }
    api.getProduct(id).then(setProduct).catch((e) => setLoadError(e.message))
  }, [id])

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current) }, [])

  async function pay(e: React.FormEvent) {
    e.preventDefault()
    if (!product) return
    setError(null)
    setSubmitting(true)
    try {
      const c = await api.createCharge(product.id, phone)
      setCharge(c)
      setStatus(c.status)
      // Acompanha o estado até o cliente aprovar ou recusar no telemóvel.
      pollRef.current = setInterval(async () => {
        try {
          const s = await api.getChargeStatus(c.transactionId)
          setStatus(s.status)
          if (s.status !== 'pending' && pollRef.current) clearInterval(pollRef.current)
        } catch { /* mantém a tentar */ }
      }, 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar o pagamento')
    } finally {
      setSubmitting(false)
    }
  }

  if (loadError) {
    return (
      <Shell>
        <p style={{ color: '#b00020' }}>{loadError}</p>
        <Link href="/">← Voltar à loja</Link>
      </Shell>
    )
  }
  if (!product) return <Shell><p>A carregar…</p></Shell>

  return (
    <Shell>
      <Link href="/" style={{ fontSize: 14 }}>← Voltar à loja</Link>
      <h1 style={{ marginBottom: 4 }}>{product.name}</h1>
      {product.description && <p style={{ color: '#666', marginTop: 0 }}>{product.description}</p>}

      {/* O preço é mostrado com destaque ANTES de qualquer pagamento. */}
      <div style={{ padding: '1rem 1.25rem', background: '#f5f7fb', borderRadius: 12, margin: '1rem 0' }}>
        <div style={{ color: '#666', fontSize: 13 }}>Vai pagar</div>
        <div style={{ fontSize: 28, fontWeight: 700 }}>{formatMoney(product.price, product.currency)}</div>
      </div>

      {!charge && (
        <form onSubmit={pay}>
          <label style={{ display: 'block', fontSize: 14, marginBottom: 6 }}>
            O seu número eMola
          </label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="84xxxxxxx"
            inputMode="tel"
            required
            style={{ width: '100%', padding: '0.7rem 0.9rem', borderRadius: 10, border: '1px solid #ccc', fontSize: 16 }}
          />
          <p style={{ color: '#666', fontSize: 13 }}>
            Vai receber um pedido de {formatMoney(product.price, product.currency)} no seu telemóvel.
            Só é cobrado se aprovar com o seu PIN.
          </p>
          {error && <p style={{ color: '#b00020' }}>{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            style={{ width: '100%', padding: '0.85rem', borderRadius: 10, border: 0, background: '#111', color: '#fff', fontSize: 16, cursor: 'pointer' }}
          >
            {submitting ? 'A iniciar…' : `Pagar ${formatMoney(product.price, product.currency)}`}
          </button>
        </form>
      )}

      {charge && (
        <div>
          {status === 'pending' && (
            <p>
              <strong>Confirme no seu telemóvel.</strong> Enviámos um pedido de{' '}
              {formatMoney(charge.amount, charge.currency)}. A aguardar a sua aprovação…
              {charge.simulated && (
                <em style={{ display: 'block', color: '#999', fontSize: 13 }}>
                  (Modo simulação: nenhum pagamento real foi iniciado.)
                </em>
              )}
            </p>
          )}
          {status === 'completed' && <p style={{ color: '#0a7d33' }}><strong>Pagamento concluído.</strong> Obrigado!</p>}
          {status === 'failed' && <p style={{ color: '#b00020' }}><strong>Pagamento não concluído.</strong> Não foi cobrado nenhum valor.</p>}
        </div>
      )}
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main style={{ maxWidth: 520, margin: '0 auto', padding: '2.5rem 1.25rem' }}>{children}</main>
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Shell><p>A carregar…</p></Shell>}>
      <CheckoutInner />
    </Suspense>
  )
}
