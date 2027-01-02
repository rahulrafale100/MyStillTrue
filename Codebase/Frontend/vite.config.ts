import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const env = loadEnv(mode, root, ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'])
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) {
    throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the project root .env')
  }
  return {
    plugins: [react()],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.SUPABASE_URL),
      'import.meta.env.VITE_SUPABASE_KEY': JSON.stringify(env.SUPABASE_PUBLISHABLE_KEY),
    },
  }
})
