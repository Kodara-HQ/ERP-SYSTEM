-- The full new-employee form: second phone, region, how the emergency contact and next of kin are related, and statutory numbers.

ALTER TABLE employees
  ADD COLUMN other_phone VARCHAR(40) NULL,
  ADD COLUMN region VARCHAR(80) NULL,
  ADD COLUMN emergency_relationship VARCHAR(60) NULL,
  ADD COLUMN next_of_kin_relationship VARCHAR(60) NULL,
  ADD COLUMN ssnit_number VARCHAR(40) NULL,
  ADD COLUMN tin_number VARCHAR(40) NULL;
