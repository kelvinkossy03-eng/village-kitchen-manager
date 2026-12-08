-- Village Kitchen Manager: PostgreSQL foundation for the Firebase replacement.
-- Apply to the Neon/Vercel PostgreSQL database only after backing it up.
CREATE TABLE IF NOT EXISTS branches (
  id text PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('Director','Manager','Waiter')),
  branch_id text REFERENCES branches(id),
  active boolean NOT NULL DEFAULT true,
  password_hash text,
  password_salt text,
  pin_hash text,
  pin_salt text,
  must_change_pin boolean NOT NULL DEFAULT false,
  pin_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'Director' AND branch_id IS NULL) OR
         (role IN ('Manager','Waiter') AND branch_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS app_users_branch_role_idx ON app_users(branch_id, role, active);

CREATE TABLE IF NOT EXISTS app_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_sessions_user_idx ON app_sessions(user_id);
CREATE INDEX IF NOT EXISTS app_sessions_expiry_idx ON app_sessions(expires_at);

CREATE TABLE IF NOT EXISTS staff_login_guards (
  guard_key text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL,
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  name text NOT NULL,
  category text,
  price numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS menu_items_branch_idx ON menu_items(branch_id);

CREATE TABLE IF NOT EXISTS customers (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  name text NOT NULL,
  phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_branch_phone_idx ON customers(branch_id, phone);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  created_by text REFERENCES app_users(id),
  table_label text,
  order_type text NOT NULL DEFAULT 'Dine-in',
  status text NOT NULL DEFAULT 'New',
  payment_status text NOT NULL DEFAULT 'Unpaid',
  payment_method text,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS orders_branch_created_idx ON orders(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_branch_status_idx ON orders(branch_id, status, payment_status);

CREATE TABLE IF NOT EXISTS order_items (
  id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  branch_id text NOT NULL REFERENCES branches(id),
  menu_item_id text REFERENCES menu_items(id) ON DELETE SET NULL,
  item_name text NOT NULL,
  quantity numeric(10,2) NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(12,2) NOT NULL CHECK (line_total >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

CREATE TABLE IF NOT EXISTS inventory (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  name text NOT NULL,
  unit text,
  quantity numeric(12,3) NOT NULL DEFAULT 0,
  reorder_level numeric(12,3) NOT NULL DEFAULT 0,
  unit_cost numeric(12,2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_branch_idx ON inventory(branch_id);

CREATE TABLE IF NOT EXISTS expenses (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  created_by text REFERENCES app_users(id),
  category text NOT NULL,
  description text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_branch_created_idx ON expenses(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS shifts (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  user_id text NOT NULL REFERENCES app_users(id),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  opening_cash numeric(12,2) NOT NULL DEFAULT 0,
  closing_cash numeric(12,2),
  notes text
);
CREATE INDEX IF NOT EXISTS shifts_branch_started_idx ON shifts(branch_id, started_at DESC);

CREATE TABLE IF NOT EXISTS print_jobs (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  order_id text REFERENCES orders(id) ON DELETE SET NULL,
  destination text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  printed_at timestamptz
);
CREATE INDEX IF NOT EXISTS print_jobs_branch_status_idx ON print_jobs(branch_id, status, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  actor_id text REFERENCES app_users(id),
  branch_id text REFERENCES branches(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_branch_created_idx ON audit_logs(branch_id, created_at DESC);


-- Complete operations coverage: branch-scoped JSON snapshot plus normalized ledgers.
-- JSON snapshot keeps existing POS workflows intact during staged UI migration;
-- normalized tables support reporting, reconciliation and future LAN sync.
CREATE TABLE IF NOT EXISTS branch_state (
  branch_id text PRIMARY KEY REFERENCES branches(id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision bigint NOT NULL DEFAULT 1,
  updated_by text REFERENCES app_users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS suppliers (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  name text NOT NULL,
  phone text,
  email text,
  address text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS suppliers_branch_idx ON suppliers(branch_id);

CREATE TABLE IF NOT EXISTS purchases (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  supplier_id text REFERENCES suppliers(id),
  reference text,
  status text NOT NULL DEFAULT 'received',
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by text REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchases_branch_created_idx ON purchases(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  inventory_id text REFERENCES inventory(id),
  item_name text NOT NULL,
  movement_type text NOT NULL,
  quantity numeric(12,3) NOT NULL,
  unit text,
  unit_cost numeric(12,2),
  reference text,
  notes text,
  created_by text REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inventory_movements_branch_created_idx ON inventory_movements(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS attendance (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  user_id text REFERENCES app_users(id),
  staff_name text NOT NULL,
  role text,
  clock_in timestamptz NOT NULL DEFAULT now(),
  clock_out timestamptz,
  notes text
);
CREATE INDEX IF NOT EXISTS attendance_branch_clock_idx ON attendance(branch_id, clock_in DESC);

CREATE TABLE IF NOT EXISTS bills (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  order_id text REFERENCES orders(id),
  customer_id text REFERENCES customers(id),
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  paid numeric(12,2) NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'unpaid',
  created_by text REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bills_branch_created_idx ON bills(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  branch_id text NOT NULL REFERENCES branches(id),
  order_id text REFERENCES orders(id),
  bill_id text REFERENCES bills(id),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL,
  reference text,
  received_by text REFERENCES app_users(id),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_branch_received_idx ON payments(branch_id, received_at DESC);
