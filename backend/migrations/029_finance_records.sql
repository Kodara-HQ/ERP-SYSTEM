-- Finance records, round 1.
-- Income: every amount received is recorded, with its source, payer, payment method, tax and status,
-- and posts to the ledger only when it is confirmed. Refunds and reversals post their own journals.
-- Expenses: a payment request keeps its approval status and gains a separate payment status, so an
-- approved expense can stay unpaid or be paid in parts.
-- Budgets: a name, a category, a revised amount, and Draft and Closed statuses. Spending is checked
-- against the approved (or revised) allocation less what is spent and committed.

CREATE TABLE income_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id BIGINT UNSIGNED NOT NULL,
  reference_number VARCHAR(40) NOT NULL,
  receipt_number VARCHAR(40) NULL,
  customer_invoice_id BIGINT UNSIGNED NULL,
  customer_id BIGINT UNSIGNED NULL,
  revenue_date DATE NOT NULL,
  revenue_source ENUM('sales', 'services', 'investment', 'other') NOT NULL,
  payer_name VARCHAR(160) NOT NULL,
  description VARCHAR(400) NOT NULL,
  department_id BIGINT UNSIGNED NULL,
  branch_id BIGINT UNSIGNED NULL,
  payment_method ENUM('cash', 'bank_transfer', 'mobile_money', 'cheque') NOT NULL,
  cash_account_id BIGINT UNSIGNED NOT NULL,
  income_account_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(14, 2) NOT NULL,
  tax_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  net_amount DECIMAL(14, 2) NOT NULL,
  refunded_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  transaction_reference VARCHAR(80) NULL,
  status ENUM('draft', 'confirmed', 'reversed') NOT NULL DEFAULT 'draft',
  journal_id BIGINT UNSIGNED NULL,
  reversal_journal_id BIGINT UNSIGNED NULL,
  reversal_reason VARCHAR(400) NULL,
  recorded_by BIGINT UNSIGNED NOT NULL,
  confirmed_by BIGINT UNSIGNED NULL,
  confirmed_at DATETIME(3) NULL,
  reversed_by BIGINT UNSIGNED NULL,
  reversed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_income_records_reference (reference_number),
  UNIQUE KEY uq_income_records_receipt (receipt_number),
  KEY idx_income_records_date (company_id, revenue_date),
  KEY idx_income_records_invoice (customer_invoice_id),
  CONSTRAINT fk_income_records_company FOREIGN KEY (company_id) REFERENCES companies (id),
  CONSTRAINT fk_income_records_invoice FOREIGN KEY (customer_invoice_id) REFERENCES customer_invoices (id),
  CONSTRAINT fk_income_records_customer FOREIGN KEY (customer_id) REFERENCES customers (id),
  CONSTRAINT fk_income_records_department FOREIGN KEY (department_id) REFERENCES departments (id),
  CONSTRAINT fk_income_records_branch FOREIGN KEY (branch_id) REFERENCES branches (id),
  CONSTRAINT fk_income_records_cash FOREIGN KEY (cash_account_id) REFERENCES cash_accounts (id),
  CONSTRAINT fk_income_records_account FOREIGN KEY (income_account_id) REFERENCES ledger_accounts (id),
  CONSTRAINT fk_income_records_journal FOREIGN KEY (journal_id) REFERENCES journals (id),
  CONSTRAINT fk_income_records_reversal FOREIGN KEY (reversal_journal_id) REFERENCES journals (id),
  CONSTRAINT fk_income_records_recorder FOREIGN KEY (recorded_by) REFERENCES users (id),
  CONSTRAINT fk_income_records_confirmer FOREIGN KEY (confirmed_by) REFERENCES users (id),
  CONSTRAINT fk_income_records_reverser FOREIGN KEY (reversed_by) REFERENCES users (id),
  CONSTRAINT chk_income_records_amounts CHECK (
    amount > 0 AND tax_amount >= 0 AND tax_amount < amount AND net_amount = amount - tax_amount
    AND refunded_amount >= 0 AND refunded_amount <= amount
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE income_refunds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  income_record_id BIGINT UNSIGNED NOT NULL,
  refund_date DATE NOT NULL,
  amount DECIMAL(14, 2) NOT NULL,
  cash_account_id BIGINT UNSIGNED NOT NULL,
  payment_method ENUM('cash', 'bank_transfer', 'mobile_money', 'cheque') NOT NULL,
  transaction_reference VARCHAR(80) NULL,
  reason VARCHAR(400) NOT NULL,
  journal_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_income_refunds_record (income_record_id),
  CONSTRAINT fk_income_refunds_record FOREIGN KEY (income_record_id) REFERENCES income_records (id),
  CONSTRAINT fk_income_refunds_cash FOREIGN KEY (cash_account_id) REFERENCES cash_accounts (id),
  CONSTRAINT fk_income_refunds_journal FOREIGN KEY (journal_id) REFERENCES journals (id),
  CONSTRAINT fk_income_refunds_user FOREIGN KEY (created_by) REFERENCES users (id),
  CONSTRAINT chk_income_refunds_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE expense_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_request_id BIGINT UNSIGNED NOT NULL,
  cash_account_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(14, 2) NOT NULL,
  paid_on DATE NOT NULL,
  payment_method ENUM('cash', 'bank_transfer', 'mobile_money', 'cheque') NULL,
  transaction_reference VARCHAR(80) NULL,
  journal_id BIGINT UNSIGNED NOT NULL,
  paid_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_expense_payments_request (payment_request_id),
  CONSTRAINT fk_expense_payments_request FOREIGN KEY (payment_request_id) REFERENCES payment_requests (id),
  CONSTRAINT fk_expense_payments_cash FOREIGN KEY (cash_account_id) REFERENCES cash_accounts (id),
  CONSTRAINT fk_expense_payments_journal FOREIGN KEY (journal_id) REFERENCES journals (id),
  CONSTRAINT fk_expense_payments_user FOREIGN KEY (paid_by) REFERENCES users (id),
  CONSTRAINT chk_expense_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE budgets
  ADD COLUMN name VARCHAR(160) NULL,
  ADD COLUMN category VARCHAR(20) NOT NULL DEFAULT 'operational',
  ADD COLUMN revised_amount DECIMAL(14, 2) NULL,
  ADD COLUMN revision_reason VARCHAR(400) NULL,
  ADD COLUMN approved_by BIGINT UNSIGNED NULL,
  ADD COLUMN approved_at TIMESTAMP NULL,
  ADD COLUMN closed_by BIGINT UNSIGNED NULL,
  ADD COLUMN closed_at TIMESTAMP NULL,
  DROP CONSTRAINT IF EXISTS budgets_status_check,
  ADD CONSTRAINT chk_budgets_status CHECK (status IN ('draft', 'submitted', 'returned', 'approved', 'rejected', 'cancelled', 'closed')),
  ADD CONSTRAINT chk_budgets_category CHECK (category IN ('operational', 'capital', 'administrative')),
  ADD CONSTRAINT chk_budgets_revised CHECK (revised_amount IS NULL OR revised_amount >= 0),
  ADD CONSTRAINT fk_budgets_approver FOREIGN KEY (approved_by) REFERENCES users (id),
  ADD CONSTRAINT fk_budgets_closer FOREIGN KEY (closed_by) REFERENCES users (id);

UPDATE budgets SET name = LEFT(purpose, 160) WHERE name IS NULL;

ALTER TABLE budgets MODIFY name VARCHAR(160) NOT NULL;

ALTER TABLE payment_requests
  ADD COLUMN expense_date DATE NULL,
  ADD COLUMN tax_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN payment_method VARCHAR(20) NULL,
  ADD COLUMN document_number VARCHAR(60) NULL,
  ADD COLUMN budget_id BIGINT UNSIGNED NULL,
  ADD COLUMN payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  ADD COLUMN amount_paid DECIMAL(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN payment_date DATE NULL,
  ADD COLUMN approved_by BIGINT UNSIGNED NULL,
  ADD COLUMN approved_at TIMESTAMP NULL,
  ADD CONSTRAINT fk_payment_requests_budget FOREIGN KEY (budget_id) REFERENCES budgets (id),
  ADD CONSTRAINT fk_payment_requests_approver FOREIGN KEY (approved_by) REFERENCES users (id),
  ADD CONSTRAINT chk_payment_requests_method CHECK (payment_method IS NULL OR payment_method IN ('cash', 'bank_transfer', 'mobile_money', 'cheque')),
  ADD CONSTRAINT chk_payment_requests_payment_status CHECK (payment_status IN ('unpaid', 'partially_paid', 'paid')),
  ADD CONSTRAINT chk_payment_requests_paid CHECK (amount_paid >= 0 AND amount_paid <= amount AND tax_amount >= 0 AND tax_amount < amount);

UPDATE payment_requests SET payment_status = 'paid', amount_paid = amount WHERE status = 'paid';

UPDATE payment_requests SET payment_date = (SELECT j.journal_date FROM journals j WHERE j.id = payment_requests.journal_id) WHERE journal_id IS NOT NULL;

UPDATE payment_requests SET expense_date = CAST(created_at AS DATE) WHERE expense_date IS NULL;

ALTER TABLE payment_requests MODIFY expense_date DATE NOT NULL;

INSERT INTO expense_payments (payment_request_id, cash_account_id, amount, paid_on, journal_id, paid_by)
SELECT r.id, r.cash_account_id, r.amount, j.journal_date, r.journal_id, j.created_by
FROM payment_requests r JOIN journals j ON j.id = r.journal_id;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '1200', 'Input tax recoverable', 'asset', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '2100', 'Taxes payable', 'liability', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '4100', 'Service income', 'income', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '4200', 'Investment income', 'income', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '4900', 'Other income', 'income', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '5200', 'Transport', 'expense', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '5300', 'Utilities', 'expense', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '5400', 'Fuel', 'expense', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '5500', 'Maintenance and repairs', 'expense', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ledger_accounts (company_id, code, name, account_type, status)
SELECT id, '5600', 'Office and administration', 'expense', 'active' FROM companies
ON DUPLICATE KEY UPDATE name = name;
