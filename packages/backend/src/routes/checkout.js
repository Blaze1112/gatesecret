/**
 * Checkout (montado em /api/checkout). Cobrança iniciada pelo cliente.
 *
 * Princípios:
 * - O cliente escolhe um produto e vê o preço ANTES de pagar.
 * - O PREÇO vem sempre do produto no servidor — o corpo do pedido nunca
 *   define o valor. Assim ninguém pode cobrar um valor diferente do mostrado.
 * - A cobrança é SEMPRE contra o número que o próprio cliente indica no
 *   checkout; não há forma de disparar cobranças em massa contra terceiros.
 * - O cliente aprova no telemóvel; o provedor confirma depois por webhook.
 *
 * Rotas:
 * - POST /                cria uma cobrança para { product_id, customer_phone }.
 * - GET  /:id             estado de uma cobrança (para o cliente acompanhar).
 * - POST /webhook         o provedor atualiza o estado (pago/erro). Público,
 *                         mas com assinatura verificada.
 */

import { Router } from 'express'
import { supabase } from '../supabaseClient.js'
import { requestPayment, verifyWebhook, providerConfigured } from '../paymentProvider.js'

const router = Router()

// Moçambique: aceita 84/85/86/87 xxxxxxx, com ou sem +258.
function normalizePhone(value) {
  if (typeof value !== 'string') return null
  const digits = value.replace(/[\s-]/g, '').replace(/^\+?258/, '')
  return /^8[2-7]\d{7}$/.test(digits) ? digits : null
}

/**
 * POST /api/checkout
 * Corpo: { product_id, customer_phone }
 * O valor NÃO vem do corpo — é lido do produto.
 */
router.post('/', async (req, res) => {
  try {
    const { product_id } = req.body || {}
    const phone = normalizePhone(req.body?.customer_phone)

    if (!product_id) {
      return res.status(400).json({ success: false, error: 'Produto é obrigatório' })
    }
    if (!phone) {
      return res.status(400).json({ success: false, error: 'Número de telemóvel inválido' })
    }

    // Preço e dono vêm do servidor.
    const { data: product, error: prodError } = await supabase
      .from('products')
      .select('id, name, price, currency, merchant_id, active')
      .eq('id', product_id)
      .maybeSingle()

    if (prodError) {
      console.error('Erro ao buscar produto:', prodError)
      return res.status(500).json({ success: false, error: prodError.message })
    }
    if (!product || !product.active) {
      return res.status(404).json({ success: false, error: 'Produto não encontrado ou indisponível' })
    }

    // Regista a tentativa como pendente, com o valor do produto.
    const { data: tx, error: txError } = await supabase
      .from('transactions')
      .insert([{
        user_id: product.merchant_id,
        product_id: product.id,
        customer_phone: phone,
        amount: product.price,
        currency: product.currency,
        type: 'payment',
        status: 'pending',
        description: `Compra: ${product.name}`
      }])
      .select()
      .single()

    if (txError) {
      console.error('Erro ao registar cobrança:', txError)
      return res.status(500).json({ success: false, error: txError.message })
    }

    // Pede ao provedor que envie o pedido de pagamento ao telemóvel do cliente.
    try {
      const { providerRef } = await requestPayment({
        phone,
        amount: product.price,
        currency: product.currency,
        reference: tx.id,
        description: product.name
      })
      await supabase
        .from('transactions')
        .update({ provider_ref: providerRef, updated_at: new Date().toISOString() })
        .eq('id', tx.id)
    } catch (provErr) {
      console.error('Provedor falhou:', provErr)
      await supabase
        .from('transactions')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', tx.id)
      return res.status(502).json({ success: false, error: 'Não foi possível iniciar o pagamento' })
    }

    return res.status(201).json({
      success: true,
      data: {
        transactionId: tx.id,
        status: 'pending',
        amount: product.price,
        currency: product.currency,
        product: product.name,
        simulated: !providerConfigured
      }
    })
  } catch (err) {
    console.error('Exceção em checkout:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * GET /api/checkout/:id
 * Estado de uma cobrança. Só devolve campos seguros (sem dados do comerciante).
 */
router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, amount, currency, status, description, created_at')
      .eq('id', req.params.id)
      .maybeSingle()

    if (error) {
      console.error('Erro ao buscar cobrança:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    if (!data) return res.status(404).json({ success: false, error: 'Cobrança não encontrada' })
    return res.status(200).json({ success: true, data })
  } catch (err) {
    console.error('Exceção em getCheckout:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

/**
 * POST /api/checkout/webhook
 * O provedor chama isto quando o cliente aprova ou recusa.
 * Corpo esperado: { reference, status } com status 'completed' | 'failed'.
 */
router.post('/webhook', async (req, res) => {
  try {
    if (!verifyWebhook(JSON.stringify(req.body), req.get('x-signature'))) {
      return res.status(401).json({ success: false, error: 'Assinatura inválida' })
    }

    const { reference, status } = req.body || {}
    const next = status === 'completed' ? 'completed' : status === 'failed' ? 'failed' : null

    if (!reference || !next) {
      return res.status(400).json({ success: false, error: 'Pedido inválido' })
    }

    // Só avança transações ainda pendentes (idempotente).
    const { error } = await supabase
      .from('transactions')
      .update({ status: next, updated_at: new Date().toISOString() })
      .or(`id.eq.${reference},provider_ref.eq.${reference}`)
      .eq('status', 'pending')

    if (error) {
      console.error('Erro no webhook:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
    return res.status(200).json({ success: true })
  } catch (err) {
    console.error('Exceção no webhook:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
})

export default router
