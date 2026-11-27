import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'bugichugi.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      industry_id TEXT NOT NULL,
      address TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'BDT',
      plan_id TEXT NOT NULL DEFAULT 'growth',
      billing_cycle TEXT NOT NULL DEFAULT 'MONTHLY',
      subscription_status TEXT NOT NULL DEFAULT 'TRIAL',
      trial_start_date TEXT NOT NULL,
      trial_end_date TEXT NOT NULL,
      renewal_date TEXT NOT NULL,
      vat_rate_bps INTEGER NOT NULL DEFAULT 500,
      service_charge_bps INTEGER NOT NULL DEFAULT 500,
      is_demo_tenant INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL,
      tenant_id TEXT REFERENCES tenants(id) ON DELETE SET NULL,
      is_demo_user INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saas_products (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      index_number TEXT NOT NULL,
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      features_json TEXT NOT NULL,
      planned_capabilities_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      audience TEXT NOT NULL,
      monthly_price_minor INTEGER,
      features_json TEXT NOT NULL,
      limits_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_categories (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL,
      current_stock REAL NOT NULL DEFAULT 0,
      min_stock_level REAL NOT NULL DEFAULT 0,
      cost_per_unit_minor INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_products (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sku TEXT NOT NULL DEFAULT '',
      regular_price_minor INTEGER NOT NULL,
      selling_price_minor INTEGER NOT NULL,
      cost_price_minor INTEGER NOT NULL DEFAULT 0,
      variations_json TEXT NOT NULL DEFAULT '[]',
      addons_json TEXT NOT NULL DEFAULT '[]',
      is_available INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      image_url TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES menu_products(id) ON DELETE CASCADE,
      ingredient_id TEXT NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      quantity REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS restaurant_tables (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      table_number TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'Main Dining',
      capacity INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      guest_count INTEGER NOT NULL DEFAULT 0,
      active_order_id TEXT,
      reservation_name TEXT,
      reservation_time TEXT
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      loyalty_points INTEGER NOT NULL DEFAULT 0,
      segment TEXT NOT NULL DEFAULT 'NEW',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      client_uuid TEXT NOT NULL,
      order_number TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      order_type TEXT NOT NULL,
      table_id TEXT,
      table_number TEXT,
      guest_count INTEGER NOT NULL DEFAULT 1,
      customer_id TEXT,
      customer_name TEXT,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      subtotal_minor INTEGER NOT NULL,
      item_discounts_minor INTEGER NOT NULL DEFAULT 0,
      bill_discount_minor INTEGER NOT NULL DEFAULT 0,
      tax_minor INTEGER NOT NULL DEFAULT 0,
      service_charge_minor INTEGER NOT NULL DEFAULT 0,
      total_minor INTEGER NOT NULL,
      paid_minor INTEGER NOT NULL DEFAULT 0,
      change_minor INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PAID',
      kitchen_status TEXT NOT NULL DEFAULT 'PENDING',
      priority TEXT NOT NULL DEFAULT 'NORMAL',
      notes TEXT NOT NULL DEFAULT '',
      stock_deducted INTEGER NOT NULL DEFAULT 0,
      stock_reversed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(tenant_id, client_uuid)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_minor INTEGER NOT NULL,
      variation_name TEXT,
      addon_names_json TEXT NOT NULL DEFAULT '[]',
      addon_total_minor INTEGER NOT NULL DEFAULT 0,
      item_discount_minor INTEGER NOT NULL DEFAULT 0,
      line_total_minor INTEGER NOT NULL,
      cost_estimate_minor INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS order_payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      method TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      reference TEXT NOT NULL DEFAULT '',
      is_manual_demo_record INTEGER NOT NULL DEFAULT 1,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      ingredient_id TEXT NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      ingredient_name TEXT NOT NULL,
      type TEXT NOT NULL,
      quantity_delta REAL NOT NULL,
      unit TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      outstanding_balance_minor INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id TEXT PRIMARY KEY,
      po_number TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      supplier_name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_minor INTEGER NOT NULL,
      paid_minor INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ORDERED',
      created_at TEXT NOT NULL,
      received_at TEXT
    );

    CREATE TABLE IF NOT EXISTS staff_members (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      shift TEXT NOT NULL DEFAULT 'Morning (09:00–17:00)',
      today_attendance TEXT NOT NULL DEFAULT 'PRESENT',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      recorded_by TEXT NOT NULL,
      incurred_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      tenant_id TEXT,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS billing_invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL,
      tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      tenant_name TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      billing_cycle TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      status TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      due_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      id TEXT PRIMARY KEY,
      annual_discount_percent INTEGER NOT NULL DEFAULT 0,
      annual_discount_label TEXT NOT NULL DEFAULT 'Configure annual discount in Super Admin',
      default_trial_days INTEGER NOT NULL DEFAULT 14,
      maintenance_mode INTEGER NOT NULL DEFAULT 0,
      support_email TEXT NOT NULL DEFAULT 'hello.bugichugistudio@gmail.com'
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_single_prod_super_admin
      ON users(role)
      WHERE role = 'SUPER_ADMIN' AND is_demo_user = 0;
  `);

  seedInitialData();
}

function seedInitialData(): void {
  const settingsCount = db.prepare('SELECT COUNT(*) as c FROM platform_settings').get() as { c: number };
  if (settingsCount.c === 0) {
    db.prepare(`
      INSERT INTO platform_settings (id, annual_discount_percent, annual_discount_label, default_trial_days, maintenance_mode, support_email)
      VALUES ('default', 0, 'Configurable annual discount (currently standard 12x rate)', 14, 0, 'hello.bugichugistudio@gmail.com')
    `).run();
  }

  const plansCount = db.prepare('SELECT COUNT(*) as c FROM subscription_plans').get() as { c: number };
  if (plansCount.c === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO subscription_plans (id, name, audience, monthly_price_minor, features_json, limits_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertPlan.run(
      'starter',
      'Starter',
      'For single-counter cafes & quick-service outlets',
      49900,
      JSON.stringify(['Basic POS', 'Billing', 'Menu Management', 'Sales Reports']),
      JSON.stringify({ branches: '1 Branch', staff: 'Up to 5 Staff', menuItems: 'Up to 150 Items', offlineSync: 'IndexedDB Local Queue' })
    );
    insertPlan.run(
      'growth',
      'Growth',
      'For scaling restaurants & dine-in kitchens',
      99900,
      JSON.stringify(['All Starter Features', 'Inventory', 'CRM', 'Staff Management', 'Advanced Sales Analytics']),
      JSON.stringify({ branches: '1–2 Branches', staff: 'Up to 20 Staff', menuItems: 'Up to 750 Items', offlineSync: 'Auto Cloud Sync' })
    );
    insertPlan.run(
      'professional',
      'Professional',
      'For multi-branch dining groups & central kitchens',
      199900,
      JSON.stringify(['All Growth Features', 'Multi-Branch Options', 'Advanced Business Reports', 'Additional Management Features']),
      JSON.stringify({ branches: 'Up to 10 Branches', staff: 'Unlimited Staff', menuItems: 'Unlimited Items', offlineSync: 'Priority Multi-Terminal Sync' })
    );
    insertPlan.run(
      'enterprise',
      'Enterprise',
      'For franchises, chains & custom industry rollouts',
      null,
      JSON.stringify(['Custom Integrations', 'Enterprise Management', 'Dedicated Support', 'Custom Business Modules']),
      JSON.stringify({ branches: 'Unlimited Branches', staff: 'Custom RBAC & SSO', menuItems: 'Central Catalog API', offlineSync: 'Dedicated SLA & Audit' })
    );
  }

  const productsCount = db.prepare('SELECT COUNT(*) as c FROM saas_products').get() as { c: number };
  if (productsCount.c === 0) {
    const insertProd = db.prepare(`
      INSERT INTO saas_products (id, code, index_number, name, tagline, description, status, is_enabled, features_json, planned_capabilities_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const products: Array<[string, string, string, string, string, string, string, number, string[], string[]]> = [
      [
        'restaurant-pos', 'RESTAURANT_POS', '01', 'Restaurant POS',
        'Full dine-in, takeaway, delivery & kitchen workflow',
        'Complete restaurant point of sale with live kitchen display, floor tables, recipe costing, and offline-first order resilience.',
        'LIVE_DEMO', 1,
        ['Food Ordering', 'Kitchen Display', 'Table Management', 'Recipe Costing', 'Inventory', 'Billing', 'Delivery', 'Sales Reporting'],
        ['Thermal Receipt Printing', 'Split & Merge Bills', 'IndexedDB Offline Engine']
      ],
      [
        'retail-pos', 'RETAIL_POS', '02', 'Retail POS',
        'High-speed barcode checkout & stock control',
        'Built for general retail shops, mini-marts, and specialty stores needing barcode scanning and purchase tracking.',
        'COMING_SOON', 0,
        ['Barcode Checkout', 'Inventory', 'Purchasing', 'Returns', 'Promotions', 'Customer Management'],
        ['Barcode Label Generator', 'Multi-Counter Till Reconciliation']
      ],
      [
        'pharmacy-pos', 'PHARMACY_POS', '03', 'Pharmacy POS',
        'Batch, expiry & regulatory stock compliance',
        'Designed for pharmacies and dispensaries requiring strict batch traceability, expiry alerts, and supplier ledgers.',
        'COMING_SOON', 0,
        ['Medicine Inventory', 'Batch Tracking', 'Expiry Alerts', 'Supplier Management', 'Regulatory Controls'],
        ['Generic Substitute Lookup', 'Near-Expiry Markdown Rules']
      ],
      [
        'grocery-pos', 'GROCERY_POS', '04', 'Grocery POS',
        'Weighted scale items & rapid supermarket lanes',
        'Engineered for grocery stores and supershops handling weight-based produce, rapid barcode billing, and perishable alerts.',
        'COMING_SOON', 0,
        ['Barcode Checkout', 'Weight-Based Products', 'Inventory', 'Supplier Management', 'Expiry Alerts'],
        ['Digital Scale Integration', 'Bulk Pack Break-Down']
      ],
      [
        'fashion-pos', 'FASHION_POS', '05', 'Fashion POS',
        'Size, color & seasonal SKU matrix',
        'Tailored for apparel, footwear, and lifestyle boutiques with variant matrices, easy exchanges, and VIP loyalty.',
        'COMING_SOON', 0,
        ['Size and Color Variations', 'SKU Management', 'Exchanges', 'Inventory', 'Customer Loyalty'],
        ['Seasonal Collection Analytics', 'Gift Card Ledger']
      ],
      [
        'electronics-pos', 'ELECTRONICS_POS', '06', 'Electronics POS',
        'IMEI, serial tracking & repair service tickets',
        'Purpose-built for mobile, gadget, and appliance retailers needing warranty claims and serial-number history.',
        'COMING_SOON', 0,
        ['IMEI and Serial Tracking', 'Warranty Management', 'Repairs', 'Inventory'],
        ['Repair Job Cards', 'Supplier RMA Tracking']
      ],
      [
        'salon-spa', 'SALON_SPA', '07', 'Salon & Spa',
        'Appointment calendar & stylist commissions',
        'Manage chair bookings, treatment packages, staff commission payouts, and repeat client preferences.',
        'COMING_SOON', 0,
        ['Appointments', 'Service Packages', 'Staff Commissions', 'Customer CRM', 'Billing'],
        ['SMS Booking Reminders', 'Membership Sessions']
      ],
      [
        'hotel-management', 'HOTEL_MANAGEMENT', '08', 'Hotel Management',
        'Room reservations, check-in & folio billing',
        'Unified front-desk room calendar, housekeeping status board, guest check-in/out, and restaurant folio posting.',
        'COMING_SOON', 0,
        ['Room Reservations', 'Check-in', 'Check-out', 'Guest Billing', 'Housekeeping'],
        ['Rate Plans & Seasons', 'Room-to-POS Charge Posting']
      ],
      [
        'wholesale-pos', 'WHOLESALE_POS', '09', 'Wholesale POS',
        'Bulk orders, tiered pricing & credit ledgers',
        'Built for B2B distributors and wholesalers managing dealer price tiers, warehouse stock, and credit collections.',
        'COMING_SOON', 0,
        ['Bulk Orders', 'Tiered Pricing', 'Credit Sales', 'Warehouse', 'Distributor Management'],
        ['Challan & Delivery Notes', 'Aging Receivables Report']
      ],
      [
        'business-manager', 'BUSINESS_MANAGER', '10', 'Business Manager',
        'Quotations, invoices, projects & expenses',
        'Lightweight ERP for agencies, consultancies, and service businesses managing client quotes, invoices, and team tasks.',
        'COMING_SOON', 0,
        ['Quotations', 'Invoices', 'Client CRM', 'Projects', 'Expenses', 'Team Management'],
        ['Recurring Retainer Billing', 'Project Margin Tracker']
      ]
    ];
    for (const p of products) {
      insertProd.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], JSON.stringify(p[8]), JSON.stringify(p[9]));
    }
  }

  // Seed Demo Tenants if empty
  const tenantCount = db.prepare('SELECT COUNT(*) as c FROM tenants').get() as { c: number };
  if (tenantCount.c === 0) {
    const now = new Date();
    const iso = (d: Date) => d.toISOString();
    const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);

    const insertTenant = db.prepare(`
      INSERT INTO tenants (id, name, owner_name, email, phone, industry_id, address, currency, plan_id, billing_cycle, subscription_status, trial_start_date, trial_end_date, renewal_date, vat_rate_bps, service_charge_bps, is_demo_tenant, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertTenant.run(
      'tenant_demo_dhaka',
      'Bugichugi Demo Restaurant',
      'Tariqul Islam (Demo)',
      'demo.restaurant@bugichugistudio.com',
      '+880 1711-000101',
      'restaurant-pos',
      'Road 71, Gulshan-2, Dhaka 1212, Bangladesh',
      'BDT',
      'growth',
      'MONTHLY',
      'ACTIVE',
      iso(addDays(now, -45)),
      iso(addDays(now, -31)),
      iso(addDays(now, 15)),
      500, // 5% VAT
      500, // 5% Service Charge
      1,
      iso(addDays(now, -45))
    );

    insertTenant.run(
      'tenant_banani_bake',
      'Banani Bakehouse & Bistro',
      'Nusrat Jahan',
      'nusrat@bananibakehouse.bd',
      '+880 1812-334455',
      'restaurant-pos',
      'Road 11, Banani, Dhaka 1213',
      'BDT',
      'starter',
      'MONTHLY',
      'TRIAL',
      iso(addDays(now, -5)),
      iso(addDays(now, 9)),
      iso(addDays(now, 9)),
      500,
      0,
      0,
      iso(addDays(now, -5))
    );

    insertTenant.run(
      'tenant_dhanmondi_spice',
      'Dhanmondi Spice Kitchen',
      'Mahmudul Hasan',
      'accounts@dhanmondispice.bd',
      '+880 1911-778899',
      'restaurant-pos',
      'Satmasjid Road, Dhanmondi, Dhaka 1209',
      'BDT',
      'professional',
      'MONTHLY',
      'ACTIVE',
      iso(addDays(now, -90)),
      iso(addDays(now, -76)),
      iso(addDays(now, 21)),
      500,
      500,
      0,
      iso(addDays(now, -90))
    );

    insertTenant.run(
      'tenant_ctg_grill',
      'Chattogram Coastal Grill',
      'Sajjad Chowdhury',
      'sajjad@ctggrill.bd',
      '+880 1611-223344',
      'restaurant-pos',
      'GEC Circle, Chattogram 4000',
      'BDT',
      'growth',
      'MONTHLY',
      'SUSPENDED',
      iso(addDays(now, -60)),
      iso(addDays(now, -46)),
      iso(addDays(now, -2)),
      500,
      500,
      0,
      iso(addDays(now, -60))
    );

    insertTenant.run(
      'tenant_uttara_cafe',
      'Uttara Urban Roasters',
      'Farhana Yasmin',
      'farhana@uttararoasters.bd',
      '+880 1755-667788',
      'restaurant-pos',
      'Sector 7, Uttara, Dhaka 1230',
      'BDT',
      'starter',
      'MONTHLY',
      'ACTIVE',
      iso(addDays(now, -30)),
      iso(addDays(now, -16)),
      iso(addDays(now, 14)),
      500,
      0,
      0,
      iso(addDays(now, -30))
    );

    // Seed Billing Invoices for Super Admin
    const insertInvoice = db.prepare(`
      INSERT INTO billing_invoices (id, invoice_number, tenant_id, tenant_name, plan_id, billing_cycle, amount_minor, status, issued_at, due_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInvoice.run('inv_1', 'INV-2026-001', 'tenant_demo_dhaka', 'Bugichugi Demo Restaurant', 'growth', 'MONTHLY', 99900, 'PAID', iso(addDays(now, -15)), iso(addDays(now, -10)));
    insertInvoice.run('inv_2', 'INV-2026-002', 'tenant_dhanmondi_spice', 'Dhanmondi Spice Kitchen', 'professional', 'MONTHLY', 199900, 'PAID', iso(addDays(now, -9)), iso(addDays(now, -4)));
    insertInvoice.run('inv_3', 'INV-2026-003', 'tenant_uttara_cafe', 'Uttara Urban Roasters', 'starter', 'MONTHLY', 49900, 'PAID', iso(addDays(now, -16)), iso(addDays(now, -11)));
    insertInvoice.run('inv_4', 'INV-2026-004', 'tenant_ctg_grill', 'Chattogram Coastal Grill', 'growth', 'MONTHLY', 99900, 'OVERDUE', iso(addDays(now, -12)), iso(addDays(now, -2)));
    insertInvoice.run('inv_5', 'INV-2026-005', 'tenant_banani_bake', 'Banani Bakehouse & Bistro', 'starter', 'MONTHLY', 0, 'TRIAL', iso(addDays(now, -5)), iso(addDays(now, 9)));

    // Seed Support Tickets
    const insertTicket = db.prepare(`
      INSERT INTO support_tickets (id, tenant_id, tenant_name, subject, priority, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertTicket.run('tkt_1', 'tenant_dhanmondi_spice', 'Dhanmondi Spice Kitchen', 'Requesting 80mm thermal printer ESC/POS margin setup', 'MEDIUM', 'IN_PROGRESS', iso(addDays(now, -2)));
    insertTicket.run('tkt_2', 'tenant_banani_bake', 'Banani Bakehouse & Bistro', 'How to import bulk bakery menu items via CSV', 'LOW', 'OPEN', iso(addDays(now, -1)));
    insertTicket.run('tkt_3', 'tenant_ctg_grill', 'Chattogram Coastal Grill', 'Billing renewal verification after bank transfer', 'HIGH', 'OPEN', iso(now));

    // Seed Demo Staff & Demo Users (for demo tenant)
    const demoPassHash = hashPassword('DemoPass#2026');
    const insertUser = db.prepare(`
      INSERT INTO users (id, email, password_hash, name, phone, role, tenant_id, is_demo_user, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertUser.run('usr_demo_owner', 'owner@demo.bugichugi.pos', demoPassHash, 'Tariqul Islam (Demo Owner)', '+880 1711-000101', 'OWNER', 'tenant_demo_dhaka', 1, iso(addDays(now, -45)));
    insertUser.run('usr_demo_manager', 'manager@demo.bugichugi.pos', demoPassHash, 'Rafiqul Alam (Demo Manager)', '+880 1711-000102', 'MANAGER', 'tenant_demo_dhaka', 1, iso(addDays(now, -40)));
    insertUser.run('usr_demo_cashier', 'cashier@demo.bugichugi.pos', demoPassHash, 'Sadia Afrin (Demo Cashier)', '+880 1711-000103', 'CASHIER', 'tenant_demo_dhaka', 1, iso(addDays(now, -35)));
    insertUser.run('usr_demo_kitchen', 'kitchen@demo.bugichugi.pos', demoPassHash, 'Chef Kamrul (Demo Kitchen)', '+880 1711-000104', 'KITCHEN_STAFF', 'tenant_demo_dhaka', 1, iso(addDays(now, -35)));

    // Seed Demo Restaurant operational data
    seedTenantRestaurantData('tenant_demo_dhaka', now);
    seedTenantRestaurantData('tenant_dhanmondi_spice', now);
    seedTenantRestaurantData('tenant_banani_bake', now);
  }
}

export function seedTenantRestaurantData(tenantId: string, now: Date = new Date()): void {
  const existingCats = db.prepare('SELECT COUNT(*) as c FROM menu_categories WHERE tenant_id = ?').get(tenantId) as { c: number };
  if (existingCats.c > 0) return;

  const iso = (d: Date) => d.toISOString();
  const suffix = tenantId === 'tenant_demo_dhaka' ? 'demo' : tenantId.slice(7, 13);

  const categories: Array<[string, string, number]> = [
    [`cat_${suffix}_burgers`, 'Burgers', 1],
    [`cat_${suffix}_pizza`, 'Pizza', 2],
    [`cat_${suffix}_rice`, 'Rice Meals', 3],
    [`cat_${suffix}_biryani`, 'Biryani', 4],
    [`cat_${suffix}_snacks`, 'Snacks', 5],
    [`cat_${suffix}_coffee`, 'Coffee', 6],
    [`cat_${suffix}_drinks`, 'Cold Drinks', 7],
  ];

  const insertCat = db.prepare('INSERT INTO menu_categories (id, tenant_id, name, sort_order, is_active) VALUES (?, ?, ?, ?, 1)');
  for (const c of categories) {
    insertCat.run(c[0], tenantId, c[1], c[2]);
  }

  // Ingredients
  const ingredients: Array<[string, string, string, number, number, number]> = [
    [`ing_${suffix}_patty`, 'Chicken Burger Patty', 'pcs', 48, 15, 7500],
    [`ing_${suffix}_beef_patty`, 'Beef Smash Patty', 'pcs', 34, 12, 11000],
    [`ing_${suffix}_bun`, 'Brioche Burger Bun', 'pcs', 62, 20, 2800],
    [`ing_${suffix}_cheddar`, 'Cheddar Cheese Slice', 'pcs', 14, 20, 2200], // Intentionally below min_stock for low stock alert!
    [`ing_${suffix}_dough`, 'Pizza Dough Ball (250g)', 'pcs', 28, 10, 4500],
    [`ing_${suffix}_mozz`, 'Mozzarella Cheese', 'g', 4200, 1200, 120],
    [`ing_${suffix}_basmati`, 'Basmati Rice', 'g', 18000, 5000, 25],
    [`ing_${suffix}_mutton`, 'Kacchi Mutton Cut', 'g', 7500, 3000, 115],
    [`ing_${suffix}_chicken_leg`, 'Chicken Quarter Piece', 'pcs', 36, 12, 9500],
    [`ing_${suffix}_wings`, 'Chicken Wing Pieces', 'pcs', 90, 30, 2400],
    [`ing_${suffix}_fries`, 'Frozen Potato Fries', 'g', 6500, 2000, 35],
    [`ing_${suffix}_coffee`, 'Arabica Espresso Beans', 'g', 1800, 500, 280],
    [`ing_${suffix}_milk`, 'Full Cream Milk', 'ml', 3500, 4000, 12], // Intentionally low stock alert!
    [`ing_${suffix}_lime`, 'Fresh Kagzi Lime', 'pcs', 55, 15, 800],
    [`ing_${suffix}_borhani`, 'House Spiced Borhani Mix', 'ml', 8000, 2000, 18],
  ];

  const insertIng = db.prepare(`
    INSERT INTO ingredients (id, tenant_id, name, unit, current_stock, min_stock_level, cost_per_unit_minor, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const ing of ingredients) {
    insertIng.run(ing[0], tenantId, ing[1], ing[2], ing[3], ing[4], ing[5], iso(now));
  }

  // Menu Products
  const products: Array<{
    id: string;
    cat: string;
    name: string;
    desc: string;
    sku: string;
    reg: number;
    sell: number;
    cost: number;
    vars: Array<{ id: string; name: string; priceDeltaMinor: number }>;
    addons: Array<{ id: string; name: string; priceMinor: number }>;
    recipe: Array<[string, number]>;
  }> = [
    {
      id: `prd_${suffix}_ch_burger`,
      cat: `cat_${suffix}_burgers`,
      name: 'Chicken Burger',
      desc: 'Crispy spiced chicken thigh fillet, cheddar slice, house garlic mayo on toasted brioche.',
      sku: 'BGR-001',
      reg: 35000,
      sell: 32000,
      cost: 12500,
      vars: [
        { id: 'v1', name: 'Single Patty', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Double Patty', priceDeltaMinor: 12000 },
      ],
      addons: [
        { id: 'a1', name: 'Extra Cheddar', priceMinor: 4500 },
        { id: 'a2', name: 'Beef Bacon Strip', priceMinor: 7500 },
      ],
      recipe: [
        [`ing_${suffix}_patty`, 1],
        [`ing_${suffix}_bun`, 1],
        [`ing_${suffix}_cheddar`, 1],
      ],
    },
    {
      id: `prd_${suffix}_bf_burger`,
      cat: `cat_${suffix}_burgers`,
      name: 'Smoky Beef Smash Burger',
      desc: 'Double seared local beef patty, caramelized onions, smoky BBQ glaze, cheddar.',
      sku: 'BGR-002',
      reg: 45000,
      sell: 42000,
      cost: 16000,
      vars: [
        { id: 'v1', name: 'Regular', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Loaded Monster', priceDeltaMinor: 15000 },
      ],
      addons: [{ id: 'a1', name: 'Extra Cheddar', priceMinor: 4500 }],
      recipe: [
        [`ing_${suffix}_beef_patty`, 1],
        [`ing_${suffix}_bun`, 1],
        [`ing_${suffix}_cheddar`, 1],
      ],
    },
    {
      id: `prd_${suffix}_bbq_pizza`,
      cat: `cat_${suffix}_pizza`,
      name: 'Smokehouse BBQ Chicken Pizza',
      desc: 'Hand-stretched 10-inch crust with smoky BBQ chicken, mozzarella, and red onion.',
      sku: 'PIZ-001',
      reg: 85000,
      sell: 79000,
      cost: 29500,
      vars: [
        { id: 'v1', name: '10" Medium', priceDeltaMinor: 0 },
        { id: 'v2', name: '12" Large', priceDeltaMinor: 24000 },
      ],
      addons: [{ id: 'a1', name: 'Extra Mozzarella Burst', priceMinor: 11000 }],
      recipe: [
        [`ing_${suffix}_dough`, 1],
        [`ing_${suffix}_mozz`, 180],
        [`ing_${suffix}_patty`, 1],
      ],
    },
    {
      id: `prd_${suffix}_margherita`,
      cat: `cat_${suffix}_pizza`,
      name: 'Margherita Classic Pizza',
      desc: 'San Marzano style tomato sauce, fresh basil, and whole-milk mozzarella.',
      sku: 'PIZ-002',
      reg: 65000,
      sell: 62000,
      cost: 21000,
      vars: [
        { id: 'v1', name: '10" Medium', priceDeltaMinor: 0 },
        { id: 'v2', name: '12" Large', priceDeltaMinor: 20000 },
      ],
      addons: [{ id: 'a1', name: 'Jalapeno & Olives', priceMinor: 6000 }],
      recipe: [
        [`ing_${suffix}_dough`, 1],
        [`ing_${suffix}_mozz`, 160],
      ],
    },
    {
      id: `prd_${suffix}_peri_rice`,
      cat: `cat_${suffix}_rice`,
      name: 'Peri Peri Chicken Rice Bowl',
      desc: 'Herb-buttered basmati rice with flame-grilled quarter chicken and chili sauce.',
      sku: 'RIC-001',
      reg: 39000,
      sell: 36000,
      cost: 15500,
      vars: [
        { id: 'v1', name: 'Mild Herb', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Extra Spicy', priceDeltaMinor: 0 },
      ],
      addons: [{ id: 'a1', name: 'Poached Egg', priceMinor: 3500 }],
      recipe: [
        [`ing_${suffix}_basmati`, 220],
        [`ing_${suffix}_chicken_leg`, 1],
      ],
    },
    {
      id: `prd_${suffix}_kacchi`,
      cat: `cat_${suffix}_biryani`,
      name: 'Dhakaiya Kacchi Mutton Biryani',
      desc: 'Traditional saffron basmati layered with slow-cooked marinated mutton and aloo.',
      sku: 'BIR-001',
      reg: 52000,
      sell: 48000,
      cost: 24000,
      vars: [
        { id: 'v1', name: 'Half Plate', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Full Platter', priceDeltaMinor: 26000 },
      ],
      addons: [
        { id: 'a1', name: 'Shami Kabab', priceMinor: 7000 },
        { id: 'a2', name: 'Jali Kabab', priceMinor: 7500 },
      ],
      recipe: [
        [`ing_${suffix}_basmati`, 260],
        [`ing_${suffix}_mutton`, 180],
      ],
    },
    {
      id: `prd_${suffix}_ch_biryani`,
      cat: `cat_${suffix}_biryani`,
      name: 'Chicken Dum Biryani',
      desc: 'Aromatic basmati rice sealed in dum with roasted chicken quarter and fried onions.',
      sku: 'BIR-002',
      reg: 36000,
      sell: 34000,
      cost: 15000,
      vars: [{ id: 'v1', name: 'Standard', priceDeltaMinor: 0 }],
      addons: [{ id: 'a1', name: 'Boiled Egg', priceMinor: 3000 }],
      recipe: [
        [`ing_${suffix}_basmati`, 240],
        [`ing_${suffix}_chicken_leg`, 1],
      ],
    },
    {
      id: `prd_${suffix}_wings`,
      cat: `cat_${suffix}_snacks`,
      name: 'Crispy Naga Wings (6 pcs)',
      desc: 'Double-fried wings tossed in authentic Sylheti Naga chili glaze.',
      sku: 'SNK-001',
      reg: 30000,
      sell: 28000,
      cost: 14400,
      vars: [
        { id: 'v1', name: '6 Pieces', priceDeltaMinor: 0 },
        { id: 'v2', name: '12 Pieces', priceDeltaMinor: 24000 },
      ],
      addons: [{ id: 'a1', name: 'Ranch Dip', priceMinor: 3500 }],
      recipe: [[`ing_${suffix}_wings`, 6]],
    },
    {
      id: `prd_${suffix}_fries`,
      cat: `cat_${suffix}_snacks`,
      name: 'Loaded Masala Fries',
      desc: 'Golden shoestring fries dusted with chaat spice and warm cheddar drizzle.',
      sku: 'SNK-002',
      reg: 21000,
      sell: 19000,
      cost: 8500,
      vars: [{ id: 'v1', name: 'Regular Basket', priceDeltaMinor: 0 }],
      addons: [{ id: 'a1', name: 'Extra Cheese Sauce', priceMinor: 4000 }],
      recipe: [
        [`ing_${suffix}_fries`, 200],
        [`ing_${suffix}_cheddar`, 1],
      ],
    },
    {
      id: `prd_${suffix}_americano`,
      cat: `cat_${suffix}_coffee`,
      name: 'Iced Americano',
      desc: 'Double espresso pulled over crystal ice with chilled spring water.',
      sku: 'COF-001',
      reg: 22000,
      sell: 21000,
      cost: 5000,
      vars: [
        { id: 'v1', name: 'Iced 12oz', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Hot 10oz', priceDeltaMinor: 0 },
      ],
      addons: [{ id: 'a1', name: 'Extra Espresso Shot', priceMinor: 6000 }],
      recipe: [[`ing_${suffix}_coffee`, 18]],
    },
    {
      id: `prd_${suffix}_latte`,
      cat: `cat_${suffix}_coffee`,
      name: 'Caramel Velvet Latte',
      desc: 'Rich espresso folded into steamed silky milk and burnt caramel.',
      sku: 'COF-002',
      reg: 28000,
      sell: 26000,
      cost: 7400,
      vars: [
        { id: 'v1', name: 'Hot', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Iced', priceDeltaMinor: 2000 },
      ],
      addons: [{ id: 'a1', name: 'Whipped Cream', priceMinor: 4000 }],
      recipe: [
        [`ing_${suffix}_coffee`, 18],
        [`ing_${suffix}_milk`, 200],
      ],
    },
    {
      id: `prd_${suffix}_lime`,
      cat: `cat_${suffix}_drinks`,
      name: 'Fresh Lime Mint Cooler',
      desc: 'Crushed kagzi lime, garden mint, rock salt, and sparkling soda.',
      sku: 'DRK-001',
      reg: 18000,
      sell: 16000,
      cost: 2800,
      vars: [{ id: 'v1', name: 'Tall Glass', priceDeltaMinor: 0 }],
      addons: [],
      recipe: [[`ing_${suffix}_lime`, 2]],
    },
    {
      id: `prd_${suffix}_borhani`,
      cat: `cat_${suffix}_drinks`,
      name: 'Traditional Dhaka Borhani',
      desc: 'Chilled spiced yogurt digestive crafted for Kacchi and Biryani platters.',
      sku: 'DRK-002',
      reg: 13000,
      sell: 12000,
      cost: 4500,
      vars: [
        { id: 'v1', name: 'Glass (250ml)', priceDeltaMinor: 0 },
        { id: 'v2', name: 'Pitcher (1L)', priceDeltaMinor: 32000 },
      ],
      addons: [],
      recipe: [[`ing_${suffix}_borhani`, 250]],
    },
  ];

  const insertProd = db.prepare(`
    INSERT INTO menu_products (id, tenant_id, category_id, name, description, sku, regular_price_minor, selling_price_minor, cost_price_minor, variations_json, addons_json, is_available, is_archived)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
  `);
  const insertRecipe = db.prepare('INSERT INTO recipes (id, tenant_id, product_id, ingredient_id, quantity) VALUES (?, ?, ?, ?, ?)');

  for (const p of products) {
    insertProd.run(p.id, tenantId, p.cat, p.name, p.desc, p.sku, p.reg, p.sell, p.cost, JSON.stringify(p.vars), JSON.stringify(p.addons));
    for (let i = 0; i < p.recipe.length; i++) {
      insertRecipe.run(`rec_${p.id}_${i}`, tenantId, p.id, p.recipe[i][0], p.recipe[i][1]);
    }
  }

  // Tables
  const tables: Array<[string, string, string, number, string, number]> = [
    [`tbl_${suffix}_1`, 'T-01', 'Main Dining', 4, 'AVAILABLE', 0],
    [`tbl_${suffix}_2`, 'T-02', 'Main Dining', 4, 'OCCUPIED', 3],
    [`tbl_${suffix}_3`, 'T-03', 'Main Dining', 2, 'AVAILABLE', 0],
    [`tbl_${suffix}_4`, 'T-04', 'Window Booth', 6, 'BILL_PENDING', 5],
    [`tbl_${suffix}_5`, 'T-05', 'Window Booth', 4, 'AVAILABLE', 0],
    [`tbl_${suffix}_6`, 'T-06', 'Window Booth', 4, 'RESERVED', 4],
    [`tbl_${suffix}_7`, 'T-07', 'Patio Lounge', 6, 'AVAILABLE', 0],
    [`tbl_${suffix}_8`, 'T-08', 'Patio Lounge', 8, 'AVAILABLE', 0],
  ];
  const insertTbl = db.prepare(`
    INSERT INTO restaurant_tables (id, tenant_id, table_number, section, capacity, status, guest_count, reservation_name, reservation_time)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of tables) {
    insertTbl.run(
      t[0], tenantId, t[1], t[2], t[3], t[4], t[5],
      t[4] === 'RESERVED' ? 'Mr. Tanvir Ahmed' : null,
      t[4] === 'RESERVED' ? '19:30' : null
    );
  }

  // Customers
  const custs: Array<[string, string, string, string, string, number, string]> = [
    [`cus_${suffix}_1`, 'Arifuzzaman Chowdhury', '+880 1712-445566', 'arif@dhakamail.bd', 'Prefers less spicy biryani, regular weekend diner', 340, 'VIP'],
    [`cus_${suffix}_2`, 'Tasnim Tabassum', '+880 1819-223311', 'tasnim.t@example.com', 'Corporate lunch account, always orders Iced Americano', 180, 'REGULAR'],
    [`cus_${suffix}_3`, 'Farhan Sadik', '+880 1914-887766', 'farhan.s@example.com', 'Delivery customer in Gulshan-1', 90, 'REGULAR'],
    [`cus_${suffix}_4`, 'Mehedi Hasan', '+880 1615-339900', 'mehedi@example.com', 'First visited last week', 30, 'NEW'],
  ];
  const insertCust = db.prepare(`
    INSERT INTO customers (id, tenant_id, name, phone, email, notes, loyalty_points, segment, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of custs) {
    insertCust.run(c[0], tenantId, c[1], c[2], c[3], c[4], c[5], c[6], iso(new Date(now.getTime() - 10 * 86400000)));
  }

  // Staff
  const staff: Array<[string, string, string, string, string, string, string]> = [
    [`stf_${suffix}_1`, 'Tariqul Islam', 'owner@demo.bugichugi.pos', '+880 1711-000101', 'OWNER', 'Full Day (10:00–22:00)', 'PRESENT'],
    [`stf_${suffix}_2`, 'Rafiqul Alam', 'manager@demo.bugichugi.pos', '+880 1711-000102', 'MANAGER', 'Morning (09:00–17:00)', 'PRESENT'],
    [`stf_${suffix}_3`, 'Sadia Afrin', 'cashier@demo.bugichugi.pos', '+880 1711-000103', 'CASHIER', 'Morning (09:00–17:00)', 'PRESENT'],
    [`stf_${suffix}_4`, 'Chef Kamrul', 'kitchen@demo.bugichugi.pos', '+880 1711-000104', 'KITCHEN_STAFF', 'Kitchen Shift A (10:00–19:00)', 'PRESENT'],
    [`stf_${suffix}_5`, 'Naimur Rahman', 'naimur@demo.bugichugi.pos', '+880 1711-000105', 'CASHIER', 'Evening (16:00–23:30)', 'LATE'],
  ];
  const insertStaff = db.prepare(`
    INSERT INTO staff_members (id, tenant_id, name, email, phone, role, is_active, shift, today_attendance, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  for (const s of staff) {
    insertStaff.run(s[0], tenantId, s[1], s[2], s[3], s[4], s[5], s[6], iso(new Date(now.getTime() - 30 * 86400000)));
  }

  // Suppliers & Purchase Orders
  const insertSup = db.prepare(`
    INSERT INTO suppliers (id, tenant_id, name, contact_person, phone, email, address, outstanding_balance_minor)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSup.run(`sup_${suffix}_1`, tenantId, 'Bengal Fresh Meats & Poultry', 'Kamal Uddin', '+880 1711-901122', 'orders@bengalfresh.bd', 'Karwan Bazar Wholesale Hub, Dhaka', 1250000);
  insertSup.run(`sup_${suffix}_2`, tenantId, 'Padma Dairy & Artisan Bakery', 'Shafiqul Islam', '+880 1811-504433', 'supply@padmadairy.bd', 'Tejgaon Industrial Area, Dhaka', 480000);

  const insertPO = db.prepare(`
    INSERT INTO purchase_orders (id, po_number, tenant_id, supplier_id, supplier_name, items_json, total_minor, paid_minor, status, created_at, received_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPO.run(
    `po_${suffix}_1`,
    'PO-2026-101',
    tenantId,
    `sup_${suffix}_1`,
    'Bengal Fresh Meats & Poultry',
    JSON.stringify([
      { ingredientId: `ing_${suffix}_patty`, ingredientName: 'Chicken Burger Patty', unit: 'pcs', quantity: 40, unitCostMinor: 7500, totalMinor: 300000 },
      { ingredientId: `ing_${suffix}_mutton`, ingredientName: 'Kacchi Mutton Cut', unit: 'g', quantity: 5000, unitCostMinor: 115, totalMinor: 575000 },
    ]),
    875000,
    875000,
    'RECEIVED',
    iso(new Date(now.getTime() - 4 * 86400000)),
    iso(new Date(now.getTime() - 3 * 86400000))
  );

  // Expenses
  const insertExp = db.prepare(`
    INSERT INTO expenses (id, tenant_id, category, title, amount_minor, notes, recorded_by, incurred_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertExp.run(`exp_${suffix}_1`, tenantId, 'RENT', 'Gulshan-2 Outlet Monthly Rent', 8500000, 'Monthly commercial lease', 'Tariqul Islam (Demo Owner)', iso(new Date(now.getTime() - 8 * 86400000)));
  insertExp.run(`exp_${suffix}_2`, tenantId, 'UTILITIES', 'DESCO Electricity & Titas Gas', 1840000, 'Kitchen & AC billing', 'Rafiqul Alam (Demo Manager)', iso(new Date(now.getTime() - 3 * 86400000)));
  insertExp.run(`exp_${suffix}_3`, tenantId, 'INGREDIENTS', 'Fresh Produce & Spice Replenishment', 640000, 'Local morning market purchase', 'Rafiqul Alam (Demo Manager)', iso(new Date(now.getTime() - 1 * 86400000)));

  // Seed realistic Orders over the past 14 days + today (so Dashboard & Reports have real DB data)
  const sampleOrders: Array<{
    daysAgo: number;
    hoursAgo: number;
    num: string;
    type: string;
    tableId: string | null;
    tableNum: string | null;
    custId: string | null;
    custName: string | null;
    method: string;
    status: string;
    kitchen: string;
    items: Array<{ prodId: string; name: string; qty: number; price: number; cost: number }>;
  }> = [
    {
      daysAgo: 0, hoursAgo: 3, num: 'ORD-1041', type: 'DINE_IN', tableId: `tbl_${suffix}_1`, tableNum: 'T-01',
      custId: `cus_${suffix}_1`, custName: 'Arifuzzaman Chowdhury', method: 'BKASH', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_kacchi`, name: 'Dhakaiya Kacchi Mutton Biryani', qty: 2, price: 48000, cost: 24000 },
        { prodId: `prd_${suffix}_borhani`, name: 'Traditional Dhaka Borhani', qty: 2, price: 12000, cost: 4500 },
      ],
    },
    {
      daysAgo: 0, hoursAgo: 2, num: 'ORD-1042', type: 'TAKEAWAY', tableId: null, tableNum: null,
      custId: `cus_${suffix}_2`, custName: 'Tasnim Tabassum', method: 'NAGAD', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_ch_burger`, name: 'Chicken Burger', qty: 2, price: 32000, cost: 12500 },
        { prodId: `prd_${suffix}_americano`, name: 'Iced Americano', qty: 2, price: 21000, cost: 5000 },
      ],
    },
    {
      daysAgo: 0, hoursAgo: 1, num: 'ORD-1043', type: 'DELIVERY', tableId: null, tableNum: null,
      custId: `cus_${suffix}_3`, custName: 'Farhan Sadik', method: 'CASH', status: 'PAID', kitchen: 'READY',
      items: [
        { prodId: `prd_${suffix}_bbq_pizza`, name: 'Smokehouse BBQ Chicken Pizza', qty: 1, price: 79000, cost: 29500 },
        { prodId: `prd_${suffix}_wings`, name: 'Crispy Naga Wings (6 pcs)', qty: 1, price: 28000, cost: 14400 },
        { prodId: `prd_${suffix}_lime`, name: 'Fresh Lime Mint Cooler', qty: 2, price: 16000, cost: 2800 },
      ],
    },
    {
      daysAgo: 0, hoursAgo: 0.3, num: 'ORD-1044', type: 'DINE_IN', tableId: `tbl_${suffix}_2`, tableNum: 'T-02',
      custId: null, custName: null, method: 'CASH', status: 'OPEN', kitchen: 'PREPARING',
      items: [
        { prodId: `prd_${suffix}_bf_burger`, name: 'Smoky Beef Smash Burger', qty: 2, price: 42000, cost: 16000 },
        { prodId: `prd_${suffix}_fries`, name: 'Loaded Masala Fries', qty: 1, price: 19000, cost: 8500 },
      ],
    },
    {
      daysAgo: 0, hoursAgo: 0.1, num: 'ORD-1045', type: 'DINE_IN', tableId: `tbl_${suffix}_4`, tableNum: 'T-04',
      custId: `cus_${suffix}_1`, custName: 'Arifuzzaman Chowdhury', method: 'CARD', status: 'OPEN', kitchen: 'PENDING',
      items: [
        { prodId: `prd_${suffix}_ch_biryani`, name: 'Chicken Dum Biryani', qty: 3, price: 34000, cost: 15000 },
        { prodId: `prd_${suffix}_latte`, name: 'Caramel Velvet Latte', qty: 2, price: 26000, cost: 7400 },
      ],
    },
    {
      daysAgo: 1, hoursAgo: 5, num: 'ORD-1038', type: 'DINE_IN', tableId: null, tableNum: 'T-03',
      custId: `cus_${suffix}_1`, custName: 'Arifuzzaman Chowdhury', method: 'CARD', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_kacchi`, name: 'Dhakaiya Kacchi Mutton Biryani', qty: 3, price: 48000, cost: 24000 },
        { prodId: `prd_${suffix}_borhani`, name: 'Traditional Dhaka Borhani', qty: 3, price: 12000, cost: 4500 },
      ],
    },
    {
      daysAgo: 2, hoursAgo: 4, num: 'ORD-1035', type: 'TAKEAWAY', tableId: null, tableNum: null,
      custId: `cus_${suffix}_2`, custName: 'Tasnim Tabassum', method: 'BKASH', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_peri_rice`, name: 'Peri Peri Chicken Rice Bowl', qty: 4, price: 36000, cost: 15500 },
        { prodId: `prd_${suffix}_americano`, name: 'Iced Americano', qty: 2, price: 21000, cost: 5000 },
      ],
    },
    {
      daysAgo: 3, hoursAgo: 6, num: 'ORD-1031', type: 'DINE_IN', tableId: null, tableNum: 'T-05',
      custId: `cus_${suffix}_4`, custName: 'Mehedi Hasan', method: 'CASH', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_margherita`, name: 'Margherita Classic Pizza', qty: 2, price: 62000, cost: 21000 },
        { prodId: `prd_${suffix}_lime`, name: 'Fresh Lime Mint Cooler', qty: 2, price: 16000, cost: 2800 },
      ],
    },
    {
      daysAgo: 5, hoursAgo: 3, num: 'ORD-1026', type: 'DELIVERY', tableId: null, tableNum: null,
      custId: `cus_${suffix}_3`, custName: 'Farhan Sadik', method: 'NAGAD', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_ch_burger`, name: 'Chicken Burger', qty: 4, price: 32000, cost: 12500 },
        { prodId: `prd_${suffix}_wings`, name: 'Crispy Naga Wings (6 pcs)', qty: 2, price: 28000, cost: 14400 },
      ],
    },
    {
      daysAgo: 7, hoursAgo: 4, num: 'ORD-1020', type: 'DINE_IN', tableId: null, tableNum: 'T-07',
      custId: `cus_${suffix}_1`, custName: 'Arifuzzaman Chowdhury', method: 'BKASH', status: 'PAID', kitchen: 'SERVED',
      items: [
        { prodId: `prd_${suffix}_bbq_pizza`, name: 'Smokehouse BBQ Chicken Pizza', qty: 2, price: 79000, cost: 29500 },
        { prodId: `prd_${suffix}_latte`, name: 'Caramel Velvet Latte', qty: 3, price: 26000, cost: 7400 },
      ],
    },
  ];

  const insertOrder = db.prepare(`
    INSERT INTO orders (id, client_uuid, order_number, tenant_id, order_type, table_id, table_number, guest_count, customer_id, customer_name, staff_id, staff_name, subtotal_minor, item_discounts_minor, bill_discount_minor, tax_minor, service_charge_minor, total_minor, paid_minor, change_minor, status, kitchen_status, priority, notes, stock_deducted, stock_reversed, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, 0, ?, ?, 'NORMAL', '', 1, 0, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO order_items (id, order_id, product_id, product_name, quantity, unit_price_minor, variation_name, addon_names_json, addon_total_minor, item_discount_minor, line_total_minor, cost_estimate_minor, notes)
    VALUES (?, ?, ?, ?, ?, ?, 'Standard', '[]', 0, 0, ?, ?, '')
  `);
  const insertPay = db.prepare(`
    INSERT INTO order_payments (id, order_id, method, amount_minor, reference, is_manual_demo_record, recorded_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `);

  for (let idx = 0; idx < sampleOrders.length; idx++) {
    const o = sampleOrders[idx];
    const orderId = `ord_${suffix}_${idx + 1}`;
    const createdAt = iso(new Date(now.getTime() - o.daysAgo * 86400000 - o.hoursAgo * 3600000));
    const subtotal = o.items.reduce((acc, it) => acc + it.price * it.qty, 0);
    const serviceCharge = Math.round((subtotal * 500) / 10000);
    const tax = Math.round((subtotal * 500) / 10000);
    const total = subtotal + serviceCharge + tax;
    const paid = o.status === 'PAID' ? total : 0;

    insertOrder.run(
      orderId, `seed-uuid-${suffix}-${idx + 1}`, o.num, tenantId, o.type,
      o.tableId, o.tableNum, 2, o.custId, o.custName,
      `stf_${suffix}_3`, 'Sadia Afrin',
      subtotal, tax, serviceCharge, total, paid,
      o.status, o.kitchen, createdAt, createdAt
    );

    if (o.status === 'OPEN' && o.tableId) {
      db.prepare('UPDATE restaurant_tables SET active_order_id = ? WHERE id = ?').run(orderId, o.tableId);
    }

    for (let j = 0; j < o.items.length; j++) {
      const it = o.items[j];
      insertItem.run(`oit_${orderId}_${j}`, orderId, it.prodId, it.name, it.qty, it.price, it.price * it.qty, it.cost * it.qty);
    }

    if (o.status === 'PAID') {
      insertPay.run(`pay_${orderId}`, orderId, o.method, total, `DEMO-${o.method}-${1000 + idx}`, createdAt);
    }
  }
}
