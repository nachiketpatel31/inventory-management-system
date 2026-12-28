-- =============================================================================
-- StockPilot - Member 3: Sales Management Module
-- Migration 2: Audit Logging, Row-Level Security (RLS), and Atomic RPCs
--
-- Reuses Member 2 role helpers:
--   - public.sp_current_user_role()
--   - public.sp_has_any_role(TEXT[])
-- =============================================================================

-- 1. Audit Log Trigger Helper (integrates with Member 1 public.audit_logs)
CREATE OR REPLACE FUNCTION public.sp_audit_sales_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_user_role TEXT;
  v_entity_id TEXT;
  v_old JSONB;
  v_new JSONB;
  v_details TEXT;
BEGIN
  IF to_regclass('public.audit_logs') IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_user_id := auth.uid();
  v_user_role := COALESCE(public.sp_current_user_role(), 'system');

  IF TG_OP = 'INSERT' THEN
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';
    v_details := format('%s created (ID: %s)', TG_TABLE_NAME, v_entity_id);
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    v_entity_id := v_new ->> 'id';
    v_details := format('%s updated (ID: %s)', TG_TABLE_NAME, v_entity_id);
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    v_entity_id := v_old ->> 'id';
    v_details := format('%s deleted (ID: %s)', TG_TABLE_NAME, v_entity_id);
  END IF;

  BEGIN
    INSERT INTO public.audit_logs (
      user_id,
      user_role,
      action,
      entity_type,
      entity_id,
      old_values,
      new_values,
      details
    ) VALUES (
      v_user_id,
      v_user_role,
      TG_OP,
      TG_TABLE_NAME,
      v_entity_id,
      v_old,
      v_new,
      v_details
    );
  EXCEPTION WHEN OTHERS THEN
    -- Preserve core transaction if Member 1 audit_logs schema differs
    NULL;
  END;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_customers ON public.customers;
CREATE TRIGGER trg_audit_customers
  AFTER INSERT OR UPDATE OR DELETE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_sales_changes();

DROP TRIGGER IF EXISTS trg_audit_sales_orders ON public.sales_orders;
CREATE TRIGGER trg_audit_sales_orders
  AFTER INSERT OR UPDATE OR DELETE ON public.sales_orders
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_sales_changes();

DROP TRIGGER IF EXISTS trg_audit_invoices ON public.invoices;
CREATE TRIGGER trg_audit_invoices
  AFTER INSERT OR UPDATE OR DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_sales_changes();

DROP TRIGGER IF EXISTS trg_audit_payments ON public.payments;
CREATE TRIGGER trg_audit_payments
  AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.sp_audit_sales_changes();

-- 2. Enable RLS on all Member 3 tables
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- 3. RLS Policies: customers
DROP POLICY IF EXISTS customers_select_active_roles ON public.customers;
CREATE POLICY customers_select_active_roles
  ON public.customers
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales', 'warehouse', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS customers_insert_sales_team ON public.customers;
CREATE POLICY customers_insert_sales_team
  ON public.customers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  );

DROP POLICY IF EXISTS customers_update_sales_team ON public.customers;
CREATE POLICY customers_update_sales_team
  ON public.customers
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  );

DROP POLICY IF EXISTS customers_delete_admin ON public.customers;
CREATE POLICY customers_delete_admin
  ON public.customers
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin'])
  );

-- 4. RLS Policies: sales_orders
DROP POLICY IF EXISTS so_select_active_roles ON public.sales_orders;
CREATE POLICY so_select_active_roles
  ON public.sales_orders
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales', 'warehouse', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS so_insert_sales_team ON public.sales_orders;
CREATE POLICY so_insert_sales_team
  ON public.sales_orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  );

DROP POLICY IF EXISTS so_update_sales_team ON public.sales_orders;
CREATE POLICY so_update_sales_team
  ON public.sales_orders
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
  );

DROP POLICY IF EXISTS so_delete_admin_draft_only ON public.sales_orders;
CREATE POLICY so_delete_admin_draft_only
  ON public.sales_orders
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin']) AND status = 'Draft'
  );

-- 5. RLS Policies: sales_order_items
DROP POLICY IF EXISTS so_items_select_active_roles ON public.sales_order_items;
CREATE POLICY so_items_select_active_roles
  ON public.sales_order_items
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales', 'warehouse', 'accountant', 'viewer'])
  );

DROP POLICY IF EXISTS so_items_insert_sales_draft ON public.sales_order_items;
CREATE POLICY so_items_insert_sales_draft
  ON public.sales_order_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
    AND EXISTS (
      SELECT 1 FROM public.sales_orders so
      WHERE so.id = sales_order_id AND so.status = 'Draft'
    )
  );

DROP POLICY IF EXISTS so_items_update_sales_draft ON public.sales_order_items;
CREATE POLICY so_items_update_sales_draft
  ON public.sales_order_items
  FOR UPDATE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
    AND EXISTS (
      SELECT 1 FROM public.sales_orders so
      WHERE so.id = sales_order_id AND so.status = 'Draft'
    )
  )
  WITH CHECK (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
    AND EXISTS (
      SELECT 1 FROM public.sales_orders so
      WHERE so.id = sales_order_id AND so.status = 'Draft'
    )
  );

DROP POLICY IF EXISTS so_items_delete_sales_draft ON public.sales_order_items;
CREATE POLICY so_items_delete_sales_draft
  ON public.sales_order_items
  FOR DELETE
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales'])
    AND EXISTS (
      SELECT 1 FROM public.sales_orders so
      WHERE so.id = sales_order_id AND so.status = 'Draft'
    )
  );

-- 6. RLS Policies: invoices (read-only directly; writes via RPC only)
DROP POLICY IF EXISTS invoices_select_active_roles ON public.invoices;
CREATE POLICY invoices_select_active_roles
  ON public.invoices
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales', 'warehouse', 'accountant', 'viewer'])
  );

-- 7. RLS Policies: payments (read-only directly; writes via RPC only)
DROP POLICY IF EXISTS payments_select_authorized_roles ON public.payments;
CREATE POLICY payments_select_authorized_roles
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    public.sp_has_any_role(ARRAY['admin', 'manager', 'sales', 'accountant', 'viewer'])
  );

-- =============================================================================
-- 8. Atomic RPC: confirm_sales_order
--    Validates stock availability under per-(product, warehouse) advisory lock,
--    inserts negative 'sale' rows into public.stock_movements, and transitions
--    the order from Draft -> Confirmed inside a single transaction.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.confirm_sales_order(
  p_order_id BIGINT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_key UUID;
  v_order RECORD;
  v_customer_status TEXT;
  v_item RECORD;
  v_available NUMERIC(12, 2);
  v_item_count INTEGER := 0;
  v_total_qty NUMERIC(12, 2) := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to confirm a sales order.';
  END IF;

  v_role := public.sp_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'sales') THEN
    RAISE EXCEPTION 'You do not have permission to confirm sales orders.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Sales order ID is required.';
  END IF;

  v_key := COALESCE(p_idempotency_key, gen_random_uuid());

  -- Prevent duplicate retry submissions across orders
  IF EXISTS (
    SELECT 1 FROM public.sales_orders WHERE stock_deduction_key = v_key
  ) THEN
    RAISE EXCEPTION 'Duplicate order confirmation detected.';
  END IF;

  -- Lock sales order row
  SELECT *
  INTO v_order
  FROM public.sales_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order #% not found.', p_order_id;
  END IF;

  IF v_order.status <> 'Draft' THEN
    RAISE EXCEPTION 'Only Draft sales orders can be confirmed (current status: %).', v_order.status;
  END IF;

  IF v_order.stock_deducted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Stock has already been deducted for %.', v_order.order_number;
  END IF;

  SELECT status INTO v_customer_status
  FROM public.customers
  WHERE id = v_order.customer_id;

  IF v_customer_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Cannot confirm sales order for an inactive customer.';
  END IF;

  -- Process items ordered by product_id to prevent deadlocks under concurrency
  FOR v_item IN
    SELECT soi.id, soi.product_id, soi.quantity, p.name AS product_name
    FROM public.sales_order_items soi
    JOIN public.products p ON p.id = soi.product_id
    WHERE soi.sales_order_id = p_order_id
    ORDER BY soi.product_id ASC
  LOOP
    -- Advisory lock per (product, warehouse) prevents concurrent overselling
    PERFORM pg_advisory_xact_lock(
      hashtextextended('stock:' || v_item.product_id::TEXT || ':' || v_order.warehouse_id::TEXT, 0)
    );

    SELECT current_stock
    INTO v_available
    FROM public.v_current_stock
    WHERE product_id = v_item.product_id
      AND warehouse_id = v_order.warehouse_id;

    v_available := COALESCE(v_available, 0);

    IF v_available < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for "%" (available: %, required: %).',
        v_item.product_name, v_available, v_item.quantity;
    END IF;

    INSERT INTO public.stock_movements (
      product_id,
      warehouse_id,
      qty_change,
      type,
      reference_type,
      reference_id,
      notes,
      created_by
    ) VALUES (
      v_item.product_id,
      v_order.warehouse_id,
      -v_item.quantity,
      'sale',
      'sales_order',
      p_order_id::TEXT,
      format('SO %s | Customer Sale', v_order.order_number),
      v_user_id
    );

    v_item_count := v_item_count + 1;
    v_total_qty := v_total_qty + v_item.quantity;
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Cannot confirm a sales order with no items.';
  END IF;

  PERFORM set_config('stockpilot.internal_so_rpc', 'on', true);

  UPDATE public.sales_orders
  SET
    status = 'Confirmed',
    confirmed_by = v_user_id,
    confirmed_at = NOW(),
    stock_deducted_at = NOW(),
    stock_deduction_key = v_key,
    updated_at = NOW()
  WHERE id = p_order_id;

  PERFORM set_config('stockpilot.internal_so_rpc', 'off', true);

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'Confirmed',
    'items_deducted', v_item_count,
    'total_qty_deducted', v_total_qty
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_sales_order(BIGINT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_sales_order(BIGINT, UUID) TO authenticated;

-- =============================================================================
-- 9. Atomic RPC: cancel_sales_order
--    Cancels Draft (no stock reversal) or reverses Confirmed/Processing/Completed
--    (admin/manager only) by appending positive 'return' rows in stock_movements.
--    Blocks cancellation if payments have already been collected on the invoice.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.cancel_sales_order(
  p_order_id BIGINT,
  p_reason TEXT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_key UUID;
  v_reason TEXT;
  v_order RECORD;
  v_invoice RECORD;
  v_item RECORD;
  v_reversed_qty NUMERIC(12, 2) := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to cancel a sales order.';
  END IF;

  v_role := public.sp_current_user_role();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Active user profile required.';
  END IF;

  v_reason := trim(COALESCE(p_reason, ''));
  IF v_reason = '' THEN
    RAISE EXCEPTION 'A cancellation reason is required.';
  END IF;

  v_key := COALESCE(p_idempotency_key, gen_random_uuid());

  IF EXISTS (
    SELECT 1 FROM public.sales_orders WHERE stock_reversal_key = v_key
  ) THEN
    RAISE EXCEPTION 'Duplicate order cancellation/reversal detected.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.sales_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order #% not found.', p_order_id;
  END IF;

  IF v_order.status = 'Cancelled' THEN
    RAISE EXCEPTION 'Sales order % is already cancelled.', v_order.order_number;
  END IF;

  -- RBAC: sales can cancel Draft only; reversing deducted orders requires admin/manager
  IF v_order.status = 'Draft' THEN
    IF v_role NOT IN ('admin', 'manager', 'sales') THEN
      RAISE EXCEPTION 'You do not have permission to cancel sales orders.';
    END IF;
  ELSE
    IF v_role NOT IN ('admin', 'manager') THEN
      RAISE EXCEPTION 'Only Admin or Manager can cancel/reverse a % sales order.', v_order.status;
    END IF;
  END IF;

  -- Block cancellation if any payment has been collected
  SELECT id, invoice_number, status, amount_paid
  INTO v_invoice
  FROM public.invoices
  WHERE sales_order_id = p_order_id
  FOR UPDATE;

  IF FOUND AND v_invoice.amount_paid > 0 THEN
    RAISE EXCEPTION 'Cannot cancel % because invoice % already has recorded payments (₹%). Handle refund/credit separately.',
      v_order.order_number, v_invoice.invoice_number, v_invoice.amount_paid;
  END IF;

  -- Reverse previously deducted stock by inserting positive 'return' movements
  IF v_order.stock_deducted_at IS NOT NULL AND v_order.stock_reversed_at IS NULL THEN
    FOR v_item IN
      SELECT soi.product_id, soi.quantity
      FROM public.sales_order_items soi
      WHERE soi.sales_order_id = p_order_id
      ORDER BY soi.product_id ASC
    LOOP
      PERFORM pg_advisory_xact_lock(
        hashtextextended('stock:' || v_item.product_id::TEXT || ':' || v_order.warehouse_id::TEXT, 0)
      );

      INSERT INTO public.stock_movements (
        product_id,
        warehouse_id,
        qty_change,
        type,
        reference_type,
        reference_id,
        notes,
        created_by
      ) VALUES (
        v_item.product_id,
        v_order.warehouse_id,
        v_item.quantity,
        'return',
        'sales_return',
        p_order_id::TEXT,
        format('SO %s Reversed: %s', v_order.order_number, v_reason),
        v_user_id
      );

      v_reversed_qty := v_reversed_qty + v_item.quantity;
    END LOOP;
  END IF;

  -- Cancel linked unpaid invoice (if any)
  IF v_invoice.id IS NOT NULL AND v_invoice.status = 'Issued' THEN
    PERFORM set_config('stockpilot.internal_invoice_rpc', 'on', true);

    UPDATE public.invoices
    SET
      status = 'Cancelled',
      payment_status = 'Cancelled',
      balance_due = 0,
      updated_at = NOW()
    WHERE id = v_invoice.id;

    PERFORM set_config('stockpilot.internal_invoice_rpc', 'off', true);
  END IF;

  PERFORM set_config('stockpilot.internal_so_rpc', 'on', true);

  UPDATE public.sales_orders
  SET
    status = 'Cancelled',
    cancelled_by = v_user_id,
    cancelled_at = NOW(),
    cancellation_reason = v_reason,
    stock_reversed_at = CASE
      WHEN v_order.stock_deducted_at IS NOT NULL AND v_order.stock_reversed_at IS NULL
        THEN NOW()
      ELSE v_order.stock_reversed_at
    END,
    stock_reversal_key = CASE
      WHEN v_order.stock_deducted_at IS NOT NULL AND v_order.stock_reversed_at IS NULL
        THEN v_key
      ELSE v_order.stock_reversal_key
    END,
    updated_at = NOW()
  WHERE id = p_order_id;

  PERFORM set_config('stockpilot.internal_so_rpc', 'off', true);

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'Cancelled',
    'stock_reversed_qty', v_reversed_qty,
    'invoice_cancelled', (v_invoice.id IS NOT NULL AND v_invoice.status = 'Issued')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_sales_order(BIGINT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_sales_order(BIGINT, TEXT, UUID) TO authenticated;

-- =============================================================================
-- 10. Atomic RPC: generate_sales_invoice
--     Generates a unique INV-YYYY-NNNN invoice with immutable customer & item
--     snapshots for Confirmed/Processing/Completed orders (one invoice per order).
-- =============================================================================
CREATE OR REPLACE FUNCTION public.generate_sales_invoice(
  p_order_id BIGINT,
  p_due_date DATE DEFAULT NULL,
  p_business_snapshot JSONB DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_order RECORD;
  v_customer_snap JSONB;
  v_items_snap JSONB;
  v_invoice_id BIGINT;
  v_invoice_number TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to generate an invoice.';
  END IF;

  v_role := public.sp_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'sales', 'accountant') THEN
    RAISE EXCEPTION 'You do not have permission to generate invoices.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.sales_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order #% not found.', p_order_id;
  END IF;

  IF v_order.status NOT IN ('Confirmed', 'Processing', 'Completed') THEN
    RAISE EXCEPTION 'Invoices can only be generated for Confirmed, Processing, or Completed orders (current status: %).', v_order.status;
  END IF;

  IF EXISTS (SELECT 1 FROM public.invoices WHERE sales_order_id = p_order_id) THEN
    RAISE EXCEPTION 'An invoice has already been generated for %.', v_order.order_number;
  END IF;

  IF p_due_date IS NOT NULL AND p_due_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Due date cannot be earlier than the invoice date.';
  END IF;

  SELECT jsonb_build_object(
    'id', c.id,
    'customer_name', c.customer_name,
    'contact_person', c.contact_person,
    'phone', c.phone,
    'email', c.email,
    'gstin', c.gstin,
    'billing_address', c.billing_address,
    'shipping_address', COALESCE(v_order.delivery_address, c.shipping_address, c.billing_address)
  )
  INTO v_customer_snap
  FROM public.customers c
  WHERE c.id = v_order.customer_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'product_id', soi.product_id,
        'product_name', p.name,
        'sku', p.sku,
        'unit', p.unit,
        'quantity', soi.quantity,
        'unit_price', soi.unit_price,
        'discount_percent', soi.discount_percent,
        'line_gross', soi.line_gross,
        'line_discount', soi.line_discount,
        'line_taxable', soi.line_taxable,
        'gst_rate', soi.gst_rate,
        'line_gst', soi.line_gst,
        'line_total', soi.line_total
      )
      ORDER BY soi.id ASC
    ),
    '[]'::JSONB
  )
  INTO v_items_snap
  FROM public.sales_order_items soi
  JOIN public.products p ON p.id = soi.product_id
  WHERE soi.sales_order_id = p_order_id;

  IF jsonb_array_length(v_items_snap) = 0 THEN
    RAISE EXCEPTION 'Cannot generate an invoice for an order with no items.';
  END IF;

  v_invoice_number := format(
    'INV-%s-%s',
    to_char(CURRENT_DATE, 'YYYY'),
    lpad(nextval('public.invoice_number_seq')::TEXT, 4, '0')
  );

  INSERT INTO public.invoices (
    invoice_number,
    sales_order_id,
    customer_id,
    invoice_date,
    due_date,
    subtotal,
    discount_total,
    taxable_total,
    gst_total,
    grand_total,
    amount_paid,
    balance_due,
    payment_status,
    status,
    customer_snapshot,
    items_snapshot,
    business_snapshot,
    notes,
    issued_by
  ) VALUES (
    v_invoice_number,
    p_order_id,
    v_order.customer_id,
    CURRENT_DATE,
    p_due_date,
    v_order.subtotal,
    v_order.discount_total,
    v_order.taxable_total,
    v_order.gst_total,
    v_order.grand_total,
    0,
    v_order.grand_total,
    'Unpaid',
    'Issued',
    v_customer_snap,
    v_items_snap,
    p_business_snapshot,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    v_user_id
  )
  RETURNING id INTO v_invoice_id;

  RETURN jsonb_build_object(
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_number,
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'grand_total', v_order.grand_total,
    'payment_status', 'Unpaid'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.generate_sales_invoice(BIGINT, DATE, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_sales_invoice(BIGINT, DATE, JSONB, TEXT) TO authenticated;

-- =============================================================================
-- 11. Atomic RPC: record_customer_payment
--     Records full/partial payments idempotently, blocks overpayment, and
--     atomically updates invoice amount_paid, balance_due, and payment_status.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.record_customer_payment(
  p_invoice_id BIGINT,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_reference_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_key UUID;
  v_amount NUMERIC(14, 2);
  v_invoice RECORD;
  v_payment_id BIGINT;
  v_payment_number TEXT;
  v_new_paid NUMERIC(14, 2);
  v_new_balance NUMERIC(14, 2);
  v_new_status TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to record a payment.';
  END IF;

  v_role := public.sp_current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'accountant') THEN
    RAISE EXCEPTION 'You do not have permission to record customer payments.';
  END IF;

  v_amount := ROUND(COALESCE(p_amount, 0), 2);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_payment_method IS NULL
     OR p_payment_method NOT IN ('Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque') THEN
    RAISE EXCEPTION 'Invalid payment method: %.', COALESCE(p_payment_method, 'NULL');
  END IF;

  v_key := COALESCE(p_idempotency_key, gen_random_uuid());

  IF EXISTS (SELECT 1 FROM public.payments WHERE idempotency_key = v_key) THEN
    RAISE EXCEPTION 'Duplicate payment submission detected.';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice #% not found.', p_invoice_id;
  END IF;

  IF v_invoice.status <> 'Issued' THEN
    RAISE EXCEPTION 'Payments can only be recorded against Issued invoices.';
  END IF;

  IF v_invoice.balance_due <= 0 OR v_invoice.payment_status = 'Paid' THEN
    RAISE EXCEPTION 'Invoice % is already fully paid.', v_invoice.invoice_number;
  END IF;

  IF v_amount > v_invoice.balance_due THEN
    RAISE EXCEPTION 'Payment amount (₹%) exceeds outstanding balance (₹%) for invoice %.',
      v_amount, v_invoice.balance_due, v_invoice.invoice_number;
  END IF;

  v_payment_number := format(
    'PAY-%s-%s',
    to_char(CURRENT_DATE, 'YYYY'),
    lpad(nextval('public.payment_number_seq')::TEXT, 4, '0')
  );

  INSERT INTO public.payments (
    payment_number,
    invoice_id,
    sales_order_id,
    customer_id,
    payment_date,
    amount,
    payment_method,
    reference_number,
    notes,
    idempotency_key,
    recorded_by
  ) VALUES (
    v_payment_number,
    v_invoice.id,
    v_invoice.sales_order_id,
    v_invoice.customer_id,
    COALESCE(p_payment_date, CURRENT_DATE),
    v_amount,
    p_payment_method,
    NULLIF(trim(COALESCE(p_reference_number, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    v_key,
    v_user_id
  )
  RETURNING id INTO v_payment_id;

  v_new_paid := ROUND(v_invoice.amount_paid + v_amount, 2);
  v_new_balance := ROUND(v_invoice.grand_total - v_new_paid, 2);
  v_new_status := CASE WHEN v_new_balance = 0 THEN 'Paid' ELSE 'Partially Paid' END;

  PERFORM set_config('stockpilot.internal_invoice_rpc', 'on', true);

  UPDATE public.invoices
  SET
    amount_paid = v_new_paid,
    balance_due = v_new_balance,
    payment_status = v_new_status,
    updated_at = NOW()
  WHERE id = v_invoice.id;

  PERFORM set_config('stockpilot.internal_invoice_rpc', 'off', true);

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'payment_number', v_payment_number,
    'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number,
    'amount', v_amount,
    'amount_paid', v_new_paid,
    'balance_due', v_new_balance,
    'payment_status', v_new_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_customer_payment(BIGINT, NUMERIC, TEXT, DATE, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_customer_payment(BIGINT, NUMERIC, TEXT, DATE, TEXT, TEXT, UUID) TO authenticated;
