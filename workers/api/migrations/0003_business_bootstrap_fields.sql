-- Phase 2: POS workspace profile fields used by the bootstrap API.
ALTER TABLE businesses ADD COLUMN owner_name TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN industry_id TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN plan_id TEXT NOT NULL DEFAULT 'starter';
ALTER TABLE businesses ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE businesses ADD COLUMN subscription_status TEXT NOT NULL DEFAULT 'TRIAL';
ALTER TABLE businesses ADD COLUMN trial_start_date TEXT;
ALTER TABLE businesses ADD COLUMN trial_end_date TEXT;
ALTER TABLE businesses ADD COLUMN renewal_date TEXT;
ALTER TABLE businesses ADD COLUMN vat_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (vat_rate_bps >= 0);
ALTER TABLE businesses ADD COLUMN service_charge_bps INTEGER NOT NULL DEFAULT 0 CHECK (service_charge_bps >= 0);
ALTER TABLE businesses ADD COLUMN business_hours TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN receipt_footer TEXT NOT NULL DEFAULT '';
ALTER TABLE businesses ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json));
