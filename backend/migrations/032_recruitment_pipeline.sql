-- Recruitment from the manpower request to the employee record.
-- A requisition is a vacancy before approval (draft, pending approval, returned, rejected). Once the
-- approval route approves it, HR advertises it with a description, requirements, a closing date and costs.
-- Applicants move through screening, shortlisting, interviews and an offer; an accepted offer creates the employee.

ALTER TABLE vacancies
  ADD COLUMN justification VARCHAR(1000) NULL,
  ADD COLUMN requirements VARCHAR(2000) NULL,
  ADD COLUMN salary_min DECIMAL(14, 2) NULL,
  ADD COLUMN salary_max DECIMAL(14, 2) NULL,
  ADD COLUMN advertising_cost DECIMAL(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN agency_cost DECIMAL(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN closing_date DATE NULL,
  ADD COLUMN advertised_on DATE NULL,
  ADD COLUMN opened_on DATE NULL,
  ADD COLUMN closed_on DATE NULL,
  ADD COLUMN filled INT NOT NULL DEFAULT 0,
  DROP CONSTRAINT IF EXISTS vacancies_status_check,
  ADD CONSTRAINT chk_vacancies_status CHECK (status IN ('draft', 'pending_approval', 'open', 'on_hold', 'filled', 'closed', 'rejected', 'returned'));

ALTER TABLE applicants
  ADD COLUMN source VARCHAR(80) NULL,
  ADD COLUMN screening_score DECIMAL(5, 2) NULL,
  ADD COLUMN hired_on DATE NULL,
  DROP CONSTRAINT IF EXISTS applicants_status_check,
  ADD CONSTRAINT chk_applicants_status CHECK (status IN ('applied', 'screened', 'shortlisted', 'interview', 'offered', 'hired', 'rejected', 'withdrawn'));

CREATE TABLE applicant_interviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  applicant_id BIGINT UNSIGNED NOT NULL,
  scheduled_at TIMESTAMP NOT NULL,
  mode ENUM('in_person', 'phone', 'video') NOT NULL DEFAULT 'in_person',
  location VARCHAR(200) NULL,
  interviewer_employee_id BIGINT UNSIGNED NULL,
  score DECIMAL(5, 2) NULL,
  recommendation ENUM('hire', 'consider', 'reject') NULL,
  comments VARCHAR(1000) NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_applicant_interviews_applicant (applicant_id),
  CONSTRAINT fk_applicant_interviews_applicant FOREIGN KEY (applicant_id) REFERENCES applicants (id),
  CONSTRAINT fk_applicant_interviews_interviewer FOREIGN KEY (interviewer_employee_id) REFERENCES employees (id),
  CONSTRAINT fk_applicant_interviews_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE job_offers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  applicant_id BIGINT UNSIGNED NOT NULL,
  basic_salary DECIMAL(14, 2) NOT NULL,
  start_date DATE NOT NULL,
  expires_on DATE NULL,
  employment_type ENUM('permanent', 'fixed_term', 'temporary', 'casual', 'intern') NOT NULL DEFAULT 'permanent',
  status ENUM('sent', 'accepted', 'declined', 'withdrawn') NOT NULL DEFAULT 'sent',
  notes VARCHAR(500) NULL,
  employee_id BIGINT UNSIGNED NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_job_offers_applicant (applicant_id, status),
  CONSTRAINT fk_job_offers_applicant FOREIGN KEY (applicant_id) REFERENCES applicants (id),
  CONSTRAINT fk_job_offers_employee FOREIGN KEY (employee_id) REFERENCES employees (id),
  CONSTRAINT fk_job_offers_user FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
