/**
 * Middleware de autenticação.
 *
 * Espera o header `Authorization: Bearer <access_token>` (o token devolvido
 * por /api/emola/verify-otp ou pelo Supabase Auth no frontend).
 * Valida o token no Supabase e coloca o utilizador em `req.user`.
 */

import { supabase } from '../supabaseClient.js'

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ success: false, error: 'Token de autenticação em falta' })
  }

  try {
    const { data, error } = await supabase.auth.getUser(token)

    if (error || !data?.user) {
      return res.status(401).json({ success: false, error: 'Token inválido ou expirado' })
    }

    req.user = data.user
    return next()
  } catch (err) {
    console.error('Exceção em requireAuth:', err)
    return res.status(500).json({ success: false, error: 'Erro interno do servidor' })
  }
}
