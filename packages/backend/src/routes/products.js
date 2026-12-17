/**
 * Produtos da loja (montado em /api/products).
 *
 * - GET /            público: lista os produtos ativos (vitrina).
 * - GET /:id         público: um produto ativo.
 * - POST /           admin: cria um produto.
 * - PATCH /:id       admin: altera um produto do próprio comerciante.
 * - DELETE /:id      admin: desativa (soft delete) um produto do comerciante.
 */

import { Router } from 'express'
import { supabase } from '../supabaseClient.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

const DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY || 'MZN'

// Só o que o comerciante pode definir. Nunca merchant_id/id a partir do corpo.
const EDITABLE_FIELDS = ['name', 'description', 'price', 'currency', 'active']

function pickEditable(body = {}) {
  const out = {}
  for (const f of EDITABLE_FIELDS) if (body[f] !== undefined) out[f] = body[f]
  return out
}

function parsePrice(value) {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

// --- Público: vitrina -------------------------------------------------------

router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('id, name, description, price, currency')
      .eq('active', true)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Erro ao listar produtos:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em listProducts:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// Admin: os produtos do próprio comerciante (inclui inativos).
// Definido ANTES de /:id para não ser capturado por ele.
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('merchant_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Erro ao listar produtos do comerciante:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em listMyProducts:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('id, name, description, price, currency')
      .eq('id', req.params.id)
      .eq('active', true)
      .maybeSingle()

    if (error) {
      console.error('Erro ao buscar produto:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) return res.status(404).json({ success: false, error: 'Produto não encontrado' })
    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em getProduct:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// --- Admin: gestão ----------------------------------------------------------

router.post('/', requireAuth, async (req, res) => {
  try {
    const fields = pickEditable(req.body)

    if (!fields.name || typeof fields.name !== 'string') {
      return res.status(400).json({ success: false, error: 'Nome é obrigatório' })
    }
    const price = parsePrice(fields.price)
    if (price === null) {
      return res.status(400).json({ success: false, error: 'Preço deve ser um número maior que zero' })
    }

    const { data, error } = await supabase
      .from('products')
      .insert([{
        name: fields.name,
        description: fields.description ?? null,
        price,
        currency: fields.currency || DEFAULT_CURRENCY,
        active: fields.active ?? true,
        merchant_id: req.user.id
      }])
      .select()
      .single()

    if (error) {
      console.error('Erro ao criar produto:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    return res.status(201).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em createProduct:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const updates = pickEditable(req.body)
    if (updates.price !== undefined) {
      const price = parsePrice(updates.price)
      if (price === null) {
        return res.status(400).json({ success: false, error: 'Preço deve ser um número maior que zero' })
      }
      updates.price = price
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, error: 'Nenhum campo para atualizar' })
    }

    const { data, error } = await supabase
      .from('products')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('merchant_id', req.user.id)
      .select()
      .maybeSingle()

    if (error) {
      console.error('Erro ao atualizar produto:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) return res.status(404).json({ success: false, error: 'Produto não encontrado' })
    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em updateProduct:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    // Soft delete: desativa, para não quebrar as transações que o referenciam.
    const { data, error } = await supabase
      .from('products')
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('merchant_id', req.user.id)
      .select('id')

    if (error) {
      console.error('Erro ao desativar produto:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data || data.length === 0) {
      return res.status(404).json({ success: false, error: 'Produto não encontrado' })
    }
    return res.status(200).json({ success: true, data: { id: req.params.id } })
  } catch (err) {
    console.error('Exceção em deleteProduct:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

export default router
