/**
 * Clientes Supabase do backend Express.
 *
 * - `supabase`: cliente admin (service role). Contorna o RLS, por isso cada
 *   consulta nas rotas DEVE filtrar por `req.user.id`.
 * - `createAuthClient()`: cliente novo e sem estado, para fluxos de login (OTP).
 *   Não usar o cliente admin para login, senão a sessão do utilizador ficaria
 *   guardada nele e passaria a ser usada nas consultas seguintes.
 */

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

const missing = [
  ['SUPABASE_URL', SUPABASE_URL],
  ['SUPABASE_ANON_KEY', SUPABASE_ANON_KEY],
  ['SUPABASE_SERVICE_ROLE_KEY', SUPABASE_SERVICE_ROLE_KEY]
].filter(([, value]) => !value).map(([name]) => name)

if (missing.length > 0) {
  throw new Error(`Variáveis de ambiente em falta: ${missing.join(', ')} (ver packages/backend/.env.example)`)
}

const serverAuthOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, serverAuthOptions)

export function createAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, serverAuthOptions)
}
