/**
 * Ponto de entrada do backend Express (deploy no Render).
 *
 * Variáveis de ambiente: ver packages/backend/.env.example
 */

import 'dotenv/config'
import express from 'express'
import cors from 'cors'

const { default: leadsRoutes } = await import('./src/routes/leads.js')
const { default: emolaRoutes } = await import('./src/routes/emola.js')
const { default: productsRoutes } = await import('./src/routes/products.js')
const { default: checkoutRoutes } = await import('./src/routes/checkout.js')

const app = express()

const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean)

app.use(cors(corsOrigins.length > 0 ? { origin: corsOrigins } : undefined))
app.use(express.json())

// Health check (usado pelo Render)
app.get('/health', (req, res) => res.json({ status: 'ok' }))

app.use('/api/leads', leadsRoutes)
app.use('/api/emola', emolaRoutes)
app.use('/api/products', productsRoutes)
app.use('/api/checkout', checkoutRoutes)

// 404 para rotas desconhecidas
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Rota não encontrada' })
})

// Erros não tratados (ex.: JSON inválido no body)
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'JSON inválido' })
  }
  console.error('Erro não tratado:', err)
  return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
})

const PORT = process.env.PORT || 3000

app.listen(PORT, () => {
  console.log(`🚀 Backend em execução na porta ${PORT}`)
  console.log('📚 Rotas: /health, /api/leads, /api/emola, /api/products, /api/checkout')
}).on('error', (err) => {
  console.error(`❌ Erro ao iniciar servidor: ${err.message}`)
  process.exit(1)
})

export default app
