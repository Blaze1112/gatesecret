/**
 * Rotas de Leads (montadas em /api/leads). Todas exigem autenticação.
 *
 * O backend usa o cliente admin (service role), que contorna o RLS:
 * por isso cada consulta filtra explicitamente por `user_id = req.user.id`.
 */

import { Router } from 'express'
import { supabase } from '../supabaseClient.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()
router.use(requireAuth)

// Campos que o cliente pode definir/alterar num lead
const EDITABLE_FIELDS = ['title', 'email', 'phone', 'status', 'value', 'source', 'notes']
const VALID_STATUSES = ['new', 'contacted', 'qualified', 'closed', 'lost']

function pickEditable(body = {}) {
  const result = {}
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) result[field] = body[field]
  }
  return result
}

/**
 * GET /api/leads
 * Lista os leads do utilizador autenticado.
 */
router.get('/', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Erro ao buscar leads:', error)
      return res.status(500).json({ success: false, error: error.message })
    }

    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em getLeads:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * POST /api/leads
 * Corpo: { title, email?, phone?, value?, source?, notes? }
 */
router.post('/', async (req, res) => {
  try {
    const fields = pickEditable(req.body)

    if (!fields.title) {
      return res.status(400).json({ success: false, error: 'Título é obrigatório' })
    }
    if (fields.status && !VALID_STATUSES.includes(fields.status)) {
      return res.status(400).json({ success: false, error: 'Status inválido' })
    }

    const { data, error } = await supabase
      .from('leads')
      .insert([{
        status: 'new',
        ...fields,
        user_id: req.user.id
      }])
      .select()
      .single()

    if (error) {
      console.error('Erro ao criar lead:', error)
      return res.status(500).json({ success: false, error: error.message })
    }

    return res.status(201).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em createLead:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * GET /api/leads/:id
 */
router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .maybeSingle()

    if (error) {
      console.error('Erro ao buscar lead:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) {
      return res.status(404).json({ success: false, error: 'Lead não encontrado' })
    }

    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em getLeadById:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * PATCH /api/leads/:id
 * Só altera os campos permitidos (não é possível mudar user_id, id, etc.).
 */
router.patch('/:id', async (req, res) => {
  try {
    const updates = pickEditable(req.body)

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, error: 'Nenhum campo para atualizar' })
    }
    if (updates.status && !VALID_STATUSES.includes(updates.status)) {
      return res.status(400).json({ success: false, error: 'Status inválido' })
    }

    const { data, error } = await supabase
      .from('leads')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select()
      .maybeSingle()

    if (error) {
      console.error('Erro ao atualizar lead:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) {
      return res.status(404).json({ success: false, error: 'Lead não encontrado' })
    }

    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em updateLead:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * DELETE /api/leads/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('leads')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id')

    if (error) {
      console.error('Erro ao apagar lead:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data || data.length === 0) {
      return res.status(404).json({ success: false, error: 'Lead não encontrado' })
    }

    return res.status(200).json({ success: true, data: { id: req.params.id } })
  } catch (err) {
    console.error('Exceção em deleteLead:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

export default router
