
const SUPABASE_URL = "https://gxqgwyiluyfppapjjlhn.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_qN4ib3ilMcnanyjiP19pqQ_-ZBDoPiq";

window.supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
