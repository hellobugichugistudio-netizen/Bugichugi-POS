-- Phase 4: idempotent order creation, inventory deductions and table occupancy.
ALTER TABLE orders ADD COLUMN client_uuid TEXT;
ALTER TABLE orders ADD COLUMN paid_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_minor >= 0);
ALTER TABLE orders ADD COLUMN change_minor INTEGER NOT NULL DEFAULT 0 CHECK (change_minor >= 0);
ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PARTIALLY_PAID','PAID'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_client_uuid ON orders(business_id,client_uuid) WHERE client_uuid IS NOT NULL;

CREATE TABLE IF NOT EXISTS order_inventory_deductions (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  ingredient_id TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id,order_id,ingredient_id),
  FOREIGN KEY (business_id,order_id) REFERENCES orders(business_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS order_table_assignments (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  table_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  guest_count INTEGER NOT NULL DEFAULT 1 CHECK (guest_count BETWEEN 1 AND 50),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (business_id,table_id),
  UNIQUE (business_id,order_id),
  FOREIGN KEY (business_id,order_id) REFERENCES orders(business_id,id) ON DELETE CASCADE
);

CREATE TRIGGER IF NOT EXISTS trg_order_inventory_deduction_before_insert
BEFORE INSERT ON order_inventory_deductions
BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM business_records WHERE business_id=NEW.business_id AND record_type='ingredients' AND id=NEW.ingredient_id) THEN RAISE(ABORT,'INGREDIENT_NOT_FOUND') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_inventory_deduction_after_insert
AFTER INSERT ON order_inventory_deductions
BEGIN
  UPDATE business_records
     SET data_json=json_set(data_json,'$.currentStock',max(0,coalesce(CAST(json_extract(data_json,'$.currentStock') AS REAL),0)-NEW.quantity)),
         version=version+1,updated_at=CURRENT_TIMESTAMP
   WHERE business_id=NEW.business_id AND record_type='ingredients' AND id=NEW.ingredient_id;
  INSERT INTO business_records (id,business_id,record_type,data_json)
  SELECT 'mov_'||lower(hex(randomblob(8))),NEW.business_id,'movements',
         json_object('tenantId',NEW.business_id,'ingredientId',NEW.ingredient_id,
           'ingredientName',json_extract(i.data_json,'$.name'),'type','ORDER_DEDUCTION',
           'quantityDelta',-NEW.quantity,'unit',json_extract(i.data_json,'$.unit'),
           'referenceId',o.order_number,'reason','Auto recipe deduction for '||o.order_number,
           'createdBy',NEW.created_by_name,'createdAt',CURRENT_TIMESTAMP)
    FROM business_records i JOIN orders o ON o.business_id=NEW.business_id AND o.id=NEW.order_id
   WHERE i.business_id=NEW.business_id AND i.record_type='ingredients' AND i.id=NEW.ingredient_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_table_assignment_before_insert
BEFORE INSERT ON order_table_assignments
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM business_records WHERE business_id=NEW.business_id AND record_type='tables' AND id=NEW.table_id
      AND upper(coalesce(json_extract(data_json,'$.status'),'AVAILABLE'))='AVAILABLE'
      AND coalesce(json_extract(data_json,'$.activeOrderId'),'')=''
  ) THEN RAISE(ABORT,'TABLE_NOT_AVAILABLE') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_table_assignment_after_insert
AFTER INSERT ON order_table_assignments
BEGIN
  UPDATE business_records
     SET data_json=json_set(data_json,'$.status','OCCUPIED','$.guestCount',NEW.guest_count,'$.activeOrderId',NEW.order_id),
         version=version+1,updated_at=CURRENT_TIMESTAMP
   WHERE business_id=NEW.business_id AND record_type='tables' AND id=NEW.table_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_order_table_assignment_after_delete
AFTER DELETE ON order_table_assignments
BEGIN
  UPDATE business_records
     SET data_json=json_set(data_json,'$.status','AVAILABLE','$.guestCount',0,'$.activeOrderId',NULL),
         version=version+1,updated_at=CURRENT_TIMESTAMP
   WHERE business_id=OLD.business_id AND record_type='tables' AND id=OLD.table_id
     AND json_extract(data_json,'$.activeOrderId')=OLD.order_id;
END;
