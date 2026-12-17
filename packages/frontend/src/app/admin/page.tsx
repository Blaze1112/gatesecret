'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api, session, formatMoney, type AdminProduct } from '@/lib/api'

export default function AdminPage() {
  const [authed, setAuthed] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setAuthed(Boolean(session.get()))
    setReady(true)
  }, [])

  if (!ready) return <Shell><p>A carregar…</p></Shell>
  return authed
    ? <Dashboard onLogout={() => setAuthed(false)} />
    : <Login onDone={() => setAuthed(true)} />
}

// --- Login por OTP ----------------------------------------------------------

function Login({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<'email' | 'otp'>('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    try { await api.requestOtp(email); setStep('otp') }
    catch (err) { setError(err instanceof Error ? err.message : 'Erro') }
    finally { setBusy(false) }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    try { await api.verifyOtp(email, otp); onDone() }
    catch (err) { setError(err instanceof Error ? err.message : 'Erro') }
    finally { setBusy(false) }
  }

  return (
    <Shell>
      <Link href="/" style={{ fontSize: 14 }}>← Loja</Link>
      <h1>Administração</h1>
      {step === 'email' ? (
        <form onSubmit={sendOtp}>
          <label style={labelStyle}>Email do comerciante</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} placeholder="voce@exemplo.com" />
          {error && <p style={errStyle}>{error}</p>}
          <button type="submit" disabled={busy} style={btnStyle}>{busy ? 'A enviar…' : 'Receber código'}</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p style={{ color: '#666', fontSize: 14 }}>Enviámos um código para {email}.</p>
          <label style={labelStyle}>Código</label>
          <input value={otp} onChange={(e) => setOtp(e.target.value)} required inputMode="numeric" style={inputStyle} placeholder="123456" />
          {error && <p style={errStyle}>{error}</p>}
          <button type="submit" disabled={busy} style={btnStyle}>{busy ? 'A verificar…' : 'Entrar'}</button>
          <button type="button" onClick={() => setStep('email')} style={linkBtnStyle}>Usar outro email</button>
        </form>
      )}
    </Shell>
  )
}

// --- Gestão de produtos -----------------------------------------------------

const EMPTY = { name: '', description: '', price: '' }

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    setLoading(true); setError(null)
    try { setProducts(await api.listMyProducts()) }
    catch (err) { setError(err instanceof Error ? err.message : 'Erro') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    const price = Number(form.price)
    try {
      if (!form.name.trim()) throw new Error('Nome é obrigatório')
      if (!Number.isFinite(price) || price <= 0) throw new Error('Preço deve ser maior que zero')
      const payload = { name: form.name.trim(), description: form.description.trim() || null, price }
      if (editing) await api.updateProduct(editing, payload)
      else await api.createProduct(payload)
      setForm(EMPTY); setEditing(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Erro') }
    finally { setBusy(false) }
  }

  function edit(p: AdminProduct) {
    setEditing(p.id)
    setForm({ name: p.name, description: p.description || '', price: String(p.price) })
  }

  async function toggleActive(p: AdminProduct) {
    setError(null)
    try {
      if (p.active) await api.deactivateProduct(p.id)
      else await api.updateProduct(p.id, { active: true })
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Erro') }
  }

  function logout() { session.clear(); onLogout() }

  return (
    <Shell wide>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link href="/" style={{ fontSize: 14 }}>← Loja</Link>
        <button onClick={logout} style={linkBtnStyle}>Terminar sessão</button>
      </div>
      <h1>Os meus produtos</h1>

      <form onSubmit={save} style={{ border: '1px solid #e2e2e2', borderRadius: 12, padding: '1rem 1.25rem', marginBottom: 20 }}>
        <strong>{editing ? 'Editar produto' : 'Novo produto'}</strong>
        <label style={labelStyle}>Nome</label>
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inputStyle} />
        <label style={labelStyle}>Descrição (opcional)</label>
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={inputStyle} />
        <label style={labelStyle}>Preço (MZN)</label>
        <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="decimal" style={inputStyle} placeholder="50.00" />
        {error && <p style={errStyle}>{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" disabled={busy} style={{ ...btnStyle, width: 'auto', flex: 1 }}>
            {busy ? 'A guardar…' : editing ? 'Guardar alterações' : 'Criar produto'}
          </button>
          {editing && <button type="button" onClick={() => { setEditing(null); setForm(EMPTY) }} style={linkBtnStyle}>Cancelar</button>}
        </div>
      </form>

      {loading ? <p>A carregar…</p> : products.length === 0 ? <p>Ainda não tens produtos.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 10 }}>
          {products.map((p) => (
            <li key={p.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
              padding: '0.9rem 1.1rem', border: '1px solid #e2e2e2', borderRadius: 10,
              opacity: p.active ? 1 : 0.55
            }}>
              <span>
                <strong>{p.name}</strong>{!p.active && <em style={{ color: '#999' }}> (inativo)</em>}
                <br /><span style={{ color: '#666', fontSize: 14 }}>{formatMoney(p.price, p.currency)}</span>
              </span>
              <span style={{ display: 'flex', gap: 10, whiteSpace: 'nowrap' }}>
                <button onClick={() => edit(p)} style={linkBtnStyle}>Editar</button>
                <button onClick={() => toggleActive(p)} style={linkBtnStyle}>{p.active ? 'Desativar' : 'Ativar'}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  )
}

// --- UI ---------------------------------------------------------------------

function Shell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <main style={{ maxWidth: wide ? 720 : 440, margin: '0 auto', padding: '2.5rem 1.25rem' }}>{children}</main>
}

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 14, margin: '12px 0 6px' }
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.7rem 0.9rem', borderRadius: 10, border: '1px solid #ccc', fontSize: 16, boxSizing: 'border-box' }
const btnStyle: React.CSSProperties = { width: '100%', marginTop: 14, padding: '0.85rem', borderRadius: 10, border: 0, background: '#111', color: '#fff', fontSize: 16, cursor: 'pointer' }
const linkBtnStyle: React.CSSProperties = { background: 'none', border: 0, color: '#2a5bd7', cursor: 'pointer', fontSize: 14, padding: 4 }
const errStyle: React.CSSProperties = { color: '#b00020', fontSize: 14 }
