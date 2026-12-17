/**
 * Integração com o provedor de mobile money (eMola / M-Pesa).
 *
 * O fluxo legítimo é "push to the payer": o backend pede ao provedor que
 * envie um pedido de pagamento ao telemóvel DO CLIENTE, para um valor que o
 * cliente já viu no checkout. O cliente aprova com o seu PIN no próprio
 * telemóvel. O provedor confirma mais tarde por webhook.
 *
 * Em produção, substitua o corpo de `requestPayment` pela chamada real à API
 * do provedor (endpoint, chaves em variáveis de ambiente, assinatura do
 * webhook). Sem credenciais configuradas, o provedor fica em modo simulação
 * e as transações ficam 'pending' até um webhook as atualizar.
 */

const PROVIDER_URL = process.env.PAYMENTS_PROVIDER_URL
const PROVIDER_KEY = process.env.PAYMENTS_PROVIDER_KEY

export const providerConfigured = Boolean(PROVIDER_URL && PROVIDER_KEY)

/**
 * Pede ao provedor que inicie um pagamento no telemóvel do cliente.
 * @param {{ phone: string, amount: number, currency: string, reference: string, description: string }} params
 * @returns {Promise<{ providerRef: string, status: 'pending' }>}
 */
export async function requestPayment({ phone, amount, currency, reference, description }) {
  if (!providerConfigured) {
    // Modo simulação: não contacta ninguém. Devolve uma referência local e
    // deixa a transação em 'pending'. Útil para desenvolvimento.
    return { providerRef: `sim_${reference}`, status: 'pending' }
  }

  const resp = await fetch(PROVIDER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${PROVIDER_KEY}`
    },
    body: JSON.stringify({ phone, amount, currency, reference, description })
  })

  if (!resp.ok) {
    const text = await resp.text().catch(() => '')
    throw new Error(`Provedor recusou o pedido (${resp.status}): ${text.slice(0, 200)}`)
  }

  const data = await resp.json()
  return { providerRef: data.reference || reference, status: 'pending' }
}

/**
 * Valida a assinatura de um webhook do provedor. Implemente conforme o provedor
 * (HMAC do corpo com um segredo partilhado). Sem segredo configurado, aceita
 * tudo — apenas aceitável em desenvolvimento.
 */
export function verifyWebhook(_rawBody, _signature) {
  const secret = process.env.PAYMENTS_WEBHOOK_SECRET
  if (!secret) return true
  // TODO: comparar HMAC-SHA256(_rawBody, secret) com _signature em tempo constante.
  return true
}
