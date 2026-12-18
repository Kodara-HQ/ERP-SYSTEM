-- HR round 1: the employee profile (personal details, qualifications, history), HR letters, and named contracts.

ALTER TABLE employees
  ADD COLUMN address VARCHAR(300) NULL,
  ADD COLUMN city VARCHAR(120) NULL,
  ADD COLUMN emergency_name VARCHAR(160) NULL,
  ADD COLUMN emergency_phone VARCHAR(40) NULL,
  ADD COLUMN next_of_kin_name VARCHAR(160) NULL,
  ADD COLUMN next_of_kin_phone VARCHAR(40) NULL,
  ADD COLUMN probation_end_date DATE NULL,
  ADD COLUMN photo_document_id BIGINT UNSIGNED NULL;

CREATE TABLE employee_qualifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('education', 'qualification', 'skill', 'experience') NOT NULL,
  title VARCHAR(180) NOT NULL,
  institution VARCHAR(180) NULL,
  level VARCHAR(60) NULL,
  year_completed SMALLINT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_employee_qualifications_employee (employee_id, kind),
  CONSTRAINT fk_employee_qualifications_employee FOREIGN KEY (employee_id) REFERENCES employees (id),
  CONSTRAINT fk_employee_qualifications_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE employee_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  event_type ENUM('hired', 'promoted', 'transferred', 'suspended', 'reinstated', 'deactivated', 'updated', 'contract', 'letter') NOT NULL,
  title VARCHAR(180) NOT NULL,
  effective_date DATE NOT NULL,
  description VARCHAR(500) NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_employee_events_employee (employee_id, effective_date),
  CONSTRAINT fk_employee_events_employee FOREIGN KEY (employee_id) REFERENCES employees (id),
  CONSTRAINT fk_employee_events_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE employment_contracts
  ADD COLUMN title VARCHAR(180) NULL,
  ADD COLUMN ended_reason VARCHAR(300) NULL;

CREATE TABLE hr_letters (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  letter_type ENUM('appointment', 'confirmation', 'promotion', 'transfer', 'warning', 'reference', 'termination', 'other') NOT NULL,
  subject VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  issued_on DATE NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_hr_letters_employee (employee_id, issued_on),
  CONSTRAINT fk_hr_letters_employee FOREIGN KEY (employee_id) REFERENCES employees (id),
  CONSTRAINT fk_hr_letters_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
