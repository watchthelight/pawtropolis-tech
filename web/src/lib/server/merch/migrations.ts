/**
 * Pawtropolis Tech -- web/src/lib/server/merch/migrations.ts
 * WHAT: The schema of the merch database, as a list of steps.
 * WHY: The file is not the bot's database and the bot's migration runner never
 *      sees it. A step that has shipped is never edited: a change is a new step.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

export interface MerchMigration {
  version: number;
  name: string;
  sql: string;
}

// Amounts are whole minor units with their currency next to them. Times are
// milliseconds. IDs of suppliers and payment services are text, always.
const BASE = `
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
) STRICT;

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}'
) STRICT;
CREATE INDEX idx_audit_at ON audit_log(at);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);

CREATE TABLE fx_rates (
  id INTEGER PRIMARY KEY,
  currency TEXT NOT NULL,
  rate TEXT NOT NULL,
  source TEXT NOT NULL,
  as_of INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL
) STRICT;
CREATE INDEX idx_fx_currency ON fx_rates(currency, as_of);

CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  connector TEXT NOT NULL,
  name TEXT NOT NULL,
  account TEXT NOT NULL,
  store_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  regions TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL CHECK (state IN ('connected','disconnected')),
  is_sample INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER,
  last_error TEXT,
  last_error_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (account, store_id)
) STRICT;

CREATE TABLE shipping_profiles (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  ships_from TEXT NOT NULL DEFAULT '',
  UNIQUE (supplier_id, key)
) STRICT;

CREATE TABLE shipping_routes (
  id INTEGER PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES shipping_profiles(id) ON DELETE CASCADE,
  country TEXT NOT NULL,
  method TEXT NOT NULL,
  label TEXT NOT NULL,
  currency TEXT NOT NULL,
  cost_first INTEGER NOT NULL CHECK (cost_first >= 0),
  cost_extra INTEGER NOT NULL CHECK (cost_extra >= 0),
  charge_first INTEGER NOT NULL CHECK (charge_first >= 0),
  charge_extra INTEGER NOT NULL CHECK (charge_extra >= 0),
  max_weight_g INTEGER,
  tracked INTEGER NOT NULL DEFAULT 1,
  make_min_days INTEGER NOT NULL,
  make_max_days INTEGER NOT NULL,
  transit_min_days INTEGER NOT NULL,
  transit_max_days INTEGER NOT NULL,
  duties TEXT NOT NULL CHECK (duties IN ('none','prepaid','recipient')),
  duties_cost INTEGER NOT NULL DEFAULT 0,
  excluded_regions TEXT NOT NULL DEFAULT '[]',
  excluded_postcodes TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL,
  checked_at INTEGER,
  checked_by TEXT,
  active INTEGER NOT NULL DEFAULT 0,
  UNIQUE (profile_id, country, method)
) STRICT;

CREATE TABLE markets (
  country TEXT PRIMARY KEY,
  open INTEGER NOT NULL DEFAULT 0,
  tax_mode TEXT NOT NULL DEFAULT 'none' CHECK (tax_mode IN ('none','added','included')),
  tax_ppm INTEGER NOT NULL DEFAULT 0,
  tax_on_shipping INTEGER NOT NULL DEFAULT 0,
  region_tax TEXT NOT NULL DEFAULT '{}',
  note TEXT NOT NULL DEFAULT '',
  reviewed_at INTEGER,
  reviewed_by TEXT
) STRICT;

CREATE TABLE imports (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER REFERENCES suppliers(id),
  kind TEXT NOT NULL CHECK (kind IN ('file','sync')),
  file_name TEXT,
  file_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('complete','partial','failed')),
  rows_read INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0,
  changed INTEGER NOT NULL DEFAULT 0,
  removed INTEGER NOT NULL DEFAULT 0,
  unchanged INTEGER NOT NULL DEFAULT 0,
  errors TEXT NOT NULL DEFAULT '[]',
  actor TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;

CREATE TABLE source_products (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  external_id TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'designed' CHECK (kind IN ('designed','blank')),
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  print_provider TEXT NOT NULL DEFAULT '',
  size_guide TEXT NOT NULL DEFAULT '',
  first_seen_at INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  UNIQUE (supplier_id, external_id)
) STRICT;

CREATE TABLE source_variants (
  id INTEGER PRIMARY KEY,
  source_product_id INTEGER NOT NULL REFERENCES source_products(id),
  external_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  color TEXT NOT NULL,
  size TEXT NOT NULL,
  cost INTEGER,
  currency TEXT NOT NULL,
  retail INTEGER,
  availability TEXT NOT NULL CHECK (availability IN ('available','unavailable','unknown')),
  design_ref TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  shipping_profile TEXT NOT NULL DEFAULT '',
  weight_g INTEGER,
  origin_country TEXT NOT NULL DEFAULT '',
  hs_code TEXT NOT NULL DEFAULT '',
  lead_days INTEGER,
  checked_at INTEGER NOT NULL,
  removed_at INTEGER,
  UNIQUE (source_product_id, external_id)
) STRICT;

CREATE TABLE source_changes (
  id INTEGER PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES imports(id),
  source_variant_id INTEGER NOT NULL REFERENCES source_variants(id),
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','accepted','dismissed')),
  decided_by TEXT,
  decided_at INTEGER,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_changes_state ON source_changes(state);

CREATE TABLE artworks (
  ref TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  approved INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT,
  approved_at INTEGER
) STRICT;

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  source_product_id INTEGER NOT NULL UNIQUE REFERENCES source_products(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  collection TEXT NOT NULL DEFAULT '',
  materials TEXT NOT NULL DEFAULT '',
  care TEXT NOT NULL DEFAULT '',
  size_guide TEXT NOT NULL DEFAULT '',
  returns_note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'draft'
    CHECK (state IN ('draft','scheduled','published','paused','archived')),
  publish_at INTEGER,
  published_at INTEGER,
  local_fields TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE variants (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  source_variant_id INTEGER NOT NULL UNIQUE REFERENCES source_variants(id),
  included INTEGER NOT NULL DEFAULT 1,
  price INTEGER CHECK (price IS NULL OR price > 0),
  approved_cost INTEGER,
  floor_exception TEXT NOT NULL DEFAULT '',
  ready_made INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX idx_variants_product ON variants(product_id);

CREATE TABLE product_images (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  file TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  alt TEXT NOT NULL DEFAULT '',
  rights_confirmed INTEGER NOT NULL DEFAULT 0,
  is_sample INTEGER NOT NULL DEFAULT 0,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX idx_images_product ON product_images(product_id, position);

CREATE TABLE price_history (
  id INTEGER PRIMARY KEY,
  variant_id INTEGER NOT NULL REFERENCES variants(id),
  old_price INTEGER,
  new_price INTEGER,
  reason TEXT NOT NULL,
  actor TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_price_history ON price_history(variant_id, at);

CREATE TABLE comparison_rows (
  id INTEGER PRIMARY KEY,
  item TEXT NOT NULL,
  spec TEXT NOT NULL,
  supplier TEXT NOT NULL,
  country TEXT NOT NULL,
  production INTEGER, production_known TEXT NOT NULL,
  placements INTEGER, placements_known TEXT NOT NULL,
  shipping INTEGER, shipping_known TEXT NOT NULL,
  supplier_tax INTEGER, supplier_tax_known TEXT NOT NULL,
  delivery_days TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (item, spec, supplier, country)
) STRICT;

CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  cart_hash TEXT NOT NULL,
  address_hash TEXT NOT NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL,
  body TEXT NOT NULL,
  total INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_by_order INTEGER
) STRICT;

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,
  token_expires_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  quote_id TEXT NOT NULL UNIQUE REFERENCES quotes(id),
  is_test INTEGER NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL,
  merchandise INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  shipping INTEGER NOT NULL,
  tax INTEGER NOT NULL,
  tax_included INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  payment_state TEXT NOT NULL
    CHECK (payment_state IN ('pending','paid','failed','expired','partly_refunded','refunded','disputed')),
  hold_reason TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
) STRICT;
CREATE INDEX idx_orders_created ON orders(created_at);
CREATE INDEX idx_orders_paid ON orders(paid_at);

CREATE TABLE payment_sessions (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  order_revision INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open','paid','failed','expired','superseded')),
  payment_ref TEXT,
  url TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_sessions_order ON payment_sessions(order_id);
CREATE INDEX idx_sessions_ref ON payment_sessions(payment_ref);

CREATE TABLE packages (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  position INTEGER NOT NULL,
  external_ref TEXT NOT NULL UNIQUE,
  method TEXT NOT NULL,
  method_label TEXT NOT NULL,
  duties TEXT NOT NULL,
  shipping_charged INTEGER NOT NULL,
  delivery_from INTEGER,
  delivery_to INTEGER,
  state TEXT NOT NULL CHECK (state IN
    ('awaiting_payment','ready','submitting','submitted','in_production','partly_shipped','shipped','delivered','attention','cancelled')),
  attention_reason TEXT,
  supplier_order_id TEXT,
  submitted_at INTEGER,
  UNIQUE (order_id, position)
) STRICT;
CREATE INDEX idx_packages_state ON packages(state);

CREATE TABLE order_lines (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  package_id INTEGER NOT NULL REFERENCES packages(id),
  variant_id INTEGER NOT NULL REFERENCES variants(id),
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  tax INTEGER NOT NULL DEFAULT 0,
  unit_cost INTEGER NOT NULL,
  unit_cost_original INTEGER NOT NULL,
  cost_currency TEXT NOT NULL,
  fx_rate TEXT,
  snapshot TEXT NOT NULL
) STRICT;
CREATE INDEX idx_lines_order ON order_lines(order_id);

CREATE TABLE shipments (
  id INTEGER PRIMARY KEY,
  package_id INTEGER NOT NULL REFERENCES packages(id),
  carrier TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  tracking_url TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL CHECK (state IN ('shipped','delayed','delivered','returned','lost')),
  covers_all INTEGER NOT NULL DEFAULT 1,
  shipped_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (package_id, carrier, tracking_number)
) STRICT;

CREATE TABLE ledger (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  package_id INTEGER REFERENCES packages(id),
  kind TEXT NOT NULL CHECK (kind IN
    ('merchandise','discount','shipping_charged','tax','refund_merchandise','refund_shipping','refund_tax',
     'production','shipping_cost','packaging','supplier_tax','duties','processor_fee','fx_cost','other_cost',
     'dispute_loss','supplier_credit')),
  amount INTEGER NOT NULL,
  basis TEXT NOT NULL CHECK (basis IN ('charged','estimate','actual')),
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  original_amount INTEGER,
  original_currency TEXT,
  fx_rate TEXT,
  reason TEXT NOT NULL DEFAULT '',
  receipt_ref TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (source, source_id, kind)
) STRICT;
CREATE INDEX idx_ledger_order ON ledger(order_id);
CREATE INDEX idx_ledger_occurred ON ledger(occurred_at);
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger
  BEGIN SELECT RAISE(ABORT, 'ledger entries are never changed'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger
  BEGIN SELECT RAISE(ABORT, 'ledger entries are never deleted'); END;

CREATE TABLE refunds (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  request_key TEXT NOT NULL UNIQUE,
  provider_id TEXT UNIQUE,
  merchandise INTEGER NOT NULL,
  shipping INTEGER NOT NULL,
  tax INTEGER NOT NULL,
  reason TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('requested','done','failed')),
  actor TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE payouts (
  id TEXT PRIMARY KEY,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  state TEXT NOT NULL,
  arrives_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE expenses (
  id INTEGER PRIMARY KEY,
  spent_at INTEGER NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  receipt_ref TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  voided_at INTEGER,
  voided_by TEXT
) STRICT;

CREATE TABLE event_receipts (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT NOT NULL,
  result TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (provider, event_id)
) STRICT;

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','running','done','review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  run_at INTEGER NOT NULL,
  locked_until INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
) STRICT;
CREATE INDEX idx_jobs_state ON jobs(state, run_at);

CREATE TABLE mails (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('held','sink','sent')),
  created_at INTEGER NOT NULL
) STRICT;
`;

export const MIGRATIONS: MerchMigration[] = [{ version: 1, name: "base", sql: BASE }];
