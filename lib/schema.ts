import { query } from "@/lib/db";
let ready:Promise<void>|null=null;
export function ensureSchema(){if(!ready)ready=(async()=>{
 await query(`CREATE TABLE IF NOT EXISTS vk_users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('Director','Manager','Waiter')),
 branch_id TEXT, active BOOLEAN NOT NULL DEFAULT TRUE, password_hash TEXT, pin_hash TEXT,
 must_change_pin BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_login_at TIMESTAMPTZ,
 permissions JSONB NOT NULL DEFAULT '{}'::jsonb
 )`);
 await query("ALTER TABLE vk_users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb");
 await query(`CREATE TABLE IF NOT EXISTS vk_workspaces (
 branch_id TEXT PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}'::jsonb,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_by TEXT
 )`);
 await query(`CREATE TABLE IF NOT EXISTS vk_login_attempts (
 attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
 window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), blocked_until TIMESTAMPTZ
 )`);
 await query(`CREATE TABLE IF NOT EXISTS vk_audit_logs (
 id BIGSERIAL PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL,
 branch_id TEXT, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 )`);
 await query(`CREATE TABLE IF NOT EXISTS vk_advanced_workspaces (
 branch_id TEXT PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}'::jsonb,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_by TEXT
 )`);
 await query("CREATE UNIQUE INDEX IF NOT EXISTS vk_one_director_idx ON vk_users(role) WHERE role='Director'");
 await query("INSERT INTO vk_workspaces(branch_id,data) VALUES ($1,$2::jsonb),($3,$4::jsonb) ON CONFLICT(branch_id) DO NOTHING",["village-kitchen-1",JSON.stringify({orders:[],menu:[],stock:[],staff:[],expenses:[],shifts:[],categoryPrices:{Soup:3500}}),"village-kitchen-2",JSON.stringify({orders:[],menu:[],stock:[],staff:[],expenses:[],shifts:[],categoryPrices:{Soup:3500}})]);
})();ready=ready.catch((error)=>{ready=null;throw error;});return ready;}
