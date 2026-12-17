import { createBrowserClient } from '@supabase/ssr'

/**
 * Cliente Supabase para o frontend (Next.js).
 * 
 * Usado em:
 * - Componentes React: para ler/escrever dados
 * - Páginas Next.js: getServerSideProps ou useEffect
 * - Formulários: insert/update de leads/transactions
 * 
 * As chaves vêm das env vars:
 * - NEXT_PUBLIC_SUPABASE_URL (pública, vai para o browser)
 * - NEXT_PUBLIC_SUPABASE_ANON_KEY (pública, vai para o browser)
 */
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)