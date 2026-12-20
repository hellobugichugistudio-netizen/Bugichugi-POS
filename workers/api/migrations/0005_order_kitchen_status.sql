-- Phase 4 groundwork: indexed kitchen status on orders.
ALTER TABLE orders ADD COLUMN kitchen_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (kitchen_status IN ('PENDING','PREPARING','READY','SERVED','CANCELLED'));
CREATE INDEX IF NOT EXISTS idx_orders_kitchen_queue ON orders(business_id,kitchen_status,created_at DESC);
