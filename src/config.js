// Disse to værdier er offentlige og må gerne ligge i koden. Adgangen styres
// af reglerne i databasen. Læg ALDRIG "secret"/"service_role"-nøglen her.
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://stfrdrggzamaelrspssa.supabase.co'
export const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_lK96h_UHJKWLKuUHCB8f8Q_iRPRW4Fw'
