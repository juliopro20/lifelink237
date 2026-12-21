CREATE TABLE IF NOT EXISTS donor_validations (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  cognito_sub VARCHAR(128) NOT NULL,
  email VARCHAR(255) NOT NULL,
  national_id_hash VARCHAR(255) NOT NULL,
  date_of_birth DATE NULL,
  biological_sex ENUM('MALE', 'FEMALE', 'OTHER') NULL,
  blood_group VARCHAR(16) NULL,
  consent_law_2010_013 BOOLEAN NOT NULL DEFAULT FALSE,
  medical_checklist_json JSON NULL,
  cni_front_key VARCHAR(255) NULL,
  cni_back_key VARCHAR(255) NULL,
  status ENUM('APPROVED', 'TEMPORARY_DEFER', 'MANUAL_REVIEW') NOT NULL,
  reasons_json JSON NOT NULL,
  cooldown_days_remaining INT NOT NULL DEFAULT 0,
  agent_trace_id VARCHAR(128) NOT NULL,
  locale VARCHAR(8) NOT NULL DEFAULT 'en',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_donor_sub (cognito_sub)
);

CREATE TABLE IF NOT EXISTS health_facilities (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  facility_id VARCHAR(64) NOT NULL UNIQUE,
  facility_name VARCHAR(255) NOT NULL,
  facility_type ENUM('HOSPITAL', 'CLINIC', 'COURIER') NOT NULL,
  region VARCHAR(64) NOT NULL,
  cognito_username VARCHAR(255) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_sub VARCHAR(128) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);