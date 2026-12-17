import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../config'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false },
})

export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    // Fejl vi selv rejser i databasen (P0001) er skrevet til brugeren.
    throw new Error(error.code === 'P0001' ? error.message : 'Noget gik galt. Tjek forbindelsen og prøv igen.')
  }
  return data
}

export function load(store, key) {
  try { return JSON.parse(store.getItem(key)) } catch { return null }
}
export function save(store, key, value) {
  try {
    if (value === null) store.removeItem(key)
    else store.setItem(key, JSON.stringify(value))
  } catch { /* privat browsing: spillet virker, men kan ikke genoptages */ }
}
