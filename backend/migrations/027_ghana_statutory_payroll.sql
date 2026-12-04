-- Ghana statutory payroll. Each payroll line keeps the SSNIT and PAYE it was calculated with,
-- so a payslip shows the same figures after the rates change. Lines prepared before this
-- migration keep zeros here: their net pay is left exactly as it was approved.

ALTER TABLE payroll_lines ADD COLUMN gross_pay DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN employee_ssnit DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN employer_ssnit DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN ssnit_tier1 DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN ssnit_tier2 DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN chargeable_income DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN paye DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_lines ADD COLUMN statutory_scheme VARCHAR(10) NULL;

ALTER TABLE payroll_runs ADD COLUMN total_paye DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN total_employee_ssnit DECIMAL(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_runs ADD COLUMN total_employer_ssnit DECIMAL(14, 2) NOT NULL DEFAULT 0;

UPDATE payroll_lines SET gross_pay = basic_salary + allowances WHERE gross_pay = 0;
