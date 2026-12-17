/**
 * Rotas principais (montadas em /api/emola).
 *
 * Públicas:      POST /request-otp, POST /verify-otp
 * Autenticadas:  GET/PATCH /user, GET /saldo, POST /transfer, POST /voucher,
 *                POST /gateway/process, POST /check-acc
 *
 * O backend usa o cliente admin (service role), que contorna o RLS:
 * por isso cada consulta filtra explicitamente por `req.user.id`.
 */

import { Router } from 'express'
import { supabase, createAuthClient } from '../supabaseClient.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

const DEFAULT_CURRENCY = process.env.DEFAULT_CURRENCY || 'MZN'

// Tipos de transação que somam ao saldo; os restantes (transfer, payment, ...) subtraem.
// 'check' é só um registo (valor 0) e é ignorado.
const CREDIT_TYPES = ['deposit', 'credit']
const IGNORED_TYPES = ['check']

function parseAmount(value) {
  const amount = typeof value === 'string' ? Number(value) : value
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : null
}

// ---------------------------------------------------------------------------
// AUTENTICAÇÃO / OTP (públicas)
// ---------------------------------------------------------------------------

/**
 * POST /api/emola/request-otp
 * Corpo: { email }
 * Envia um código OTP por email.
 */
router.post('/request-otp', async (req, res) => {
  try {
    const { email } = req.body || {}

    if (!email) {
      return res.status(400).json({ success: false, error: 'Email é obrigatório' })
    }

    const { error } = await createAuthClient().auth.signInWithOtp({ email })

    if (error) {
      console.error('Erro ao solicitar OTP:', error)
      return res.status(500).json({ success: false, error: error.message })
    }

    return res.status(200).json({ success: true, data: { message: 'Código enviado' } })
  } catch (err) {
    console.error('Exceção em requestOtp:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * POST /api/emola/verify-otp
 * Corpo: { email, otp }
 * Devolve o utilizador e a sessão. Use `session.access_token` no header
 * `Authorization: Bearer <token>` das rotas autenticadas.
 */
router.post('/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body || {}

    if (!email || !otp) {
      return res.status(400).json({ success: false, error: 'Email e código OTP são obrigatórios' })
    }

    const { data, error } = await createAuthClient().auth.verifyOtp({
      email,
      token: String(otp),
      type: 'email'
    })

    if (error) {
      console.error('Erro ao verificar OTP:', error)
      return res.status(400).json({ success: false, error: error.message })
    }

    const { session, user } = data
    return res.status(200).json({
      success: true,
      data: {
        user,
        session: session && {
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at: session.expires_at
        }
      }
    })
  } catch (err) {
    console.error('Exceção em verifyOtp:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// Daqui para baixo todas as rotas exigem autenticação
router.use(requireAuth)

// ---------------------------------------------------------------------------
// UTILIZADOR / PERFIL
// ---------------------------------------------------------------------------

/**
 * GET /api/emola/user
 */
router.get('/user', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', req.user.id)
      .maybeSingle()

    if (error) {
      console.error('Erro ao buscar utilizador:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) {
      return res.status(404).json({ success: false, error: 'Perfil não encontrado' })
    }

    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em getUser:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * PATCH /api/emola/user
 * Corpo: { full_name?, avatar_url? }
 */
router.patch('/user', async (req, res) => {
  try {
    const { full_name, avatar_url } = req.body || {}
    const updates = {}
    if (full_name !== undefined) updates.full_name = full_name
    if (avatar_url !== undefined) updates.avatar_url = avatar_url

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, error: 'Nenhum campo para atualizar' })
    }

    const { data, error } = await supabase
      .from('users')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', req.user.id)
      .select()
      .maybeSingle()

    if (error) {
      console.error('Erro ao atualizar utilizador:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) {
      return res.status(404).json({ success: false, error: 'Perfil não encontrado' })
    }

    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em updateUser:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// ---------------------------------------------------------------------------
// SALDO
// ---------------------------------------------------------------------------

/**
 * GET /api/emola/saldo
 * Calcula o saldo a partir das transações concluídas do utilizador.
 */
router.get('/saldo', async (req, res) => {
  try {
    const { data: transactions, error } = await supabase
      .from('transactions')
      .select('amount, type')
      .eq('user_id', req.user.id)
      .eq('status', 'completed')

    if (error) {
      console.error('Erro ao buscar transações:', error)
      return res.status(500).json({ success: false, error: error.message })
    }

    let saldo = 0
    for (const tx of transactions || []) {
      if (IGNORED_TYPES.includes(tx.type)) continue
      const amount = Number(tx.amount) || 0
      saldo += CREDIT_TYPES.includes(tx.type) ? amount : -amount
    }

    return res.status(200).json({ success: true, data: { saldo, currency: DEFAULT_CURRENCY } })
  } catch (err) {
    console.error('Exceção em getSaldo:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// ---------------------------------------------------------------------------
// TRANSFERÊNCIAS
// ---------------------------------------------------------------------------

/**
 * POST /api/emola/transfer
 * Corpo: { target_email, amount, description? }
 *
 * Transferência simulada: regista a transação e marca-a como concluída.
 * Em produção, aqui seria chamado o provedor de pagamento.
 */
router.post('/transfer', async (req, res) => {
  try {
    const { target_email, description } = req.body || {}
    const amount = parseAmount(req.body?.amount)

    if (!target_email) {
      return res.status(400).json({ success: false, error: 'Email de destino é obrigatório' })
    }
    if (amount === null) {
      return res.status(400).json({ success: false, error: 'Valor deve ser um número maior que zero' })
    }

    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert([{
        user_id: req.user.id,
        lead_id: null,
        amount,
        currency: DEFAULT_CURRENCY,
        type: 'transfer',
        status: 'pending',
        description: description || `Transferência para ${target_email}`
      }])
      .select()
      .single()

    if (txError) {
      console.error('Erro ao registar transação:', txError)
      return res.status(500).json({ success: false, error: txError.message })
    }

    // Simulação: o gateway confirma imediatamente
    const { error: updateError } = await supabase
      .from('transactions')
      .update({ status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', tx.id)

    if (updateError) {
      console.error('Erro ao concluir transação:', updateError)
      return res.status(500).json({ success: false, error: updateError.message })
    }

    return res.status(201).json({ success: true, data: { transactionId: tx.id, status: 'completed' } })
  } catch (err) {
    console.error('Exceção em createTransfer:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// ---------------------------------------------------------------------------
// VOUCHER / CÓDIGO PROMOCIONAL
// ---------------------------------------------------------------------------

/**
 * POST /api/emola/voucher
 * Corpo: { code }
 * TODO: validação real do voucher (ainda simulado).
 */
router.post('/voucher', async (req, res) => {
  const { code } = req.body || {}

  if (!code) {
    return res.status(400).json({ success: false, error: 'Código do voucher é obrigatório' })
  }

  return res.status(200).json({ success: true, data: { message: 'Voucher processado (simulado)' } })
})

// ---------------------------------------------------------------------------
// GATEWAY DE PAGAMENTOS
// ---------------------------------------------------------------------------

/**
 * POST /api/emola/gateway/process
 * Corpo: { amount, description? }
 *
 * Pagamento simulado: regista como pending e depois como completed.
 */
router.post('/gateway/process', async (req, res) => {
  try {
    const amount = parseAmount(req.body?.amount)
    const { description } = req.body || {}

    if (amount === null) {
      return res.status(400).json({ success: false, error: 'Valor deve ser um número maior que zero' })
    }

    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert([{
        user_id: req.user.id,
        amount,
        currency: DEFAULT_CURRENCY,
        type: 'payment',
        status: 'pending',
        description: description || 'Pagamento via gateway'
      }])
      .select()
      .single()

    if (txError) {
      console.error('Erro ao registar pagamento:', txError)
      return res.status(500).json({ success: false, error: txError.message })
    }

    // Simulação: o gateway confirma imediatamente
    const { error: updateError } = await supabase
      .from('transactions')
      .update({ status: 'completed', updated_at: new Date().toISOString() })
      .eq('id', tx.id)

    if (updateError) {
      console.error('Erro ao concluir pagamento:', updateError)
      return res.status(500).json({ success: false, error: updateError.message })
    }

    return res.status(200).json({ success: true, data: { transactionId: tx.id, status: 'completed' } })
  } catch (err) {
    console.error('Exceção em processGateway:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

// ---------------------------------------------------------------------------
// VERIFICAÇÃO DE CONTA
// ---------------------------------------------------------------------------

/**
 * POST /api/emola/check-acc
 * Corpo: { account_number, agency }
 * Regista a verificação (tipo 'check', valor 0) e devolve o estado.
 */
router.post('/check-acc', async (req, res) => {
  try {
    const { account_number, agency } = req.body || {}

    if (!account_number || !agency) {
      return res.status(400).json({ success: false, error: 'Número da conta e agência são obrigatórios' })
    }

    const { error } = await supabase
      .from('transactions')
      .insert([{
        user_id: req.user.id,
        amount: 0,
        currency: DEFAULT_CURRENCY,
        type: 'check',
        status: 'completed',
        description: `Verificação de conta: ${account_number}/${agency}`
      }])

    if (error) {
      console.error('Erro ao registar verificação:', error)
      return res.status(500).json({ success: false, error: error.message })
    }

    return res.status(200).json({ success: true, data: { checked: true } })
  } catch (err) {
    console.error('Exceção em checkAcc:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

export default router
