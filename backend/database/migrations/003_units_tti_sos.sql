-- LifeLink 237 - Scheduling, Blood Units, TTI, SOS & Agent Schema
-- Migration: 003_units_tti_sos.sql
-- Safe to re-run: CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS patterns.
-- NOTE: Existing tables are donor_profiles (PK=cognito_sub) and health_facilities.
--       bb_* tables are compatible with the LifeLink schema.

CREATE TABLE IF NOT EXISTS bb_audit_logs (
  audit_id        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id   VARCHAR(128) NULL,
  actor_role      VARCHAR(32) NOT NULL DEFAULT 'SYSTEM',
  action_type     VARCHAR(80) NOT NULL,
  entity_table    VARCHAR(64) NOT NULL,
  record_pk       VARCHAR(64) NOT NULL,
  old_value       JSON NULL,
  new_value       JSON NULL,
  request_id      VARCHAR(64) NULL,
  ip_address_v6   VARCHAR(45) NULL,
  occurred_at     TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  INDEX idx_audit_entity (entity_table, record_pk),
  INDEX idx_audit_actor (actor_user_id),
  INDEX idx_audit_occurred (occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_facilities (
  facility_id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  facility_code         VARCHAR(32) NOT NULL UNIQUE,
  facility_name         VARCHAR(160) NOT NULL,
  facility_type         ENUM('BLOOD_BANK', 'HOSPITAL', 'MOBILE_DRIVE', 'REGIONAL_HUB') NOT NULL,
  region                ENUM('LITTORAL', 'SOUTH_WEST', 'OTHER') NOT NULL DEFAULT 'OTHER',
  city                  VARCHAR(80) NOT NULL,
  address_line          VARCHAR(255) NOT NULL DEFAULT '',
  latitude              DECIMAL(9, 6) NULL,
  longitude             DECIMAL(9, 6) NULL,
  cooldown_male_days    SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  cooldown_female_days  SMALLINT UNSIGNED NOT NULL DEFAULT 120,
  cooldown_platelet_days SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_facility_city (city),
  INDEX idx_facility_region (region)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_donation_slots (
  slot_id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  facility_id         BIGINT UNSIGNED NOT NULL,
  slot_start          DATETIME NOT NULL,
  slot_end            DATETIME NOT NULL,
  capacity            SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  booked_count        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_slot_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  UNIQUE KEY uq_facility_slot (facility_id, slot_start, slot_end),
  INDEX idx_slot_start (slot_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_appointments (
  appointment_id        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  donor_sub             VARCHAR(128) NOT NULL,
  facility_id           BIGINT UNSIGNED NOT NULL,
  slot_id               BIGINT UNSIGNED NULL,
  drive_id              BIGINT UNSIGNED NULL,
  scheduled_slot_start  DATETIME NOT NULL,
  scheduled_slot_end    DATETIME NOT NULL,
  status                ENUM('BOOKED', 'REMINDER_SENT', 'COMPLETED', 'CANCELLED', 'NO_SHOW') NOT NULL DEFAULT 'BOOKED',
  reminder_24h_sent_at  DATETIME NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_appt_donor FOREIGN KEY (donor_sub) REFERENCES donor_profiles(cognito_sub),
  CONSTRAINT fk_appt_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_appt_slot FOREIGN KEY (slot_id) REFERENCES bb_donation_slots(slot_id),
  INDEX idx_appt_donor (donor_sub),
  INDEX idx_appt_slot (facility_id, scheduled_slot_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_blood_units (
  unit_id                   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  isbt128_code              VARCHAR(64) NOT NULL UNIQUE,
  parent_unit_id            BIGINT UNSIGNED NULL,
  component_type            ENUM('WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP') NOT NULL DEFAULT 'WHOLE_BLOOD',
  donor_sub                 VARCHAR(128) NOT NULL,
  facility_id               BIGINT UNSIGNED NOT NULL,
  appointment_id            BIGINT UNSIGNED NULL,
  phlebotomist_user_id      VARCHAR(128) NOT NULL,
  abo_group                 ENUM('O', 'A', 'B', 'AB', 'PENDING') NOT NULL DEFAULT 'PENDING',
  rh_factor                 ENUM('POS', 'NEG', 'PENDING') NOT NULL DEFAULT 'PENDING',
  volume_ml                 SMALLINT UNSIGNED NOT NULL,
  storage_temp_min_c        DECIMAL(4, 1) NOT NULL,
  storage_temp_max_c        DECIMAL(4, 1) NOT NULL,
  collected_at              DATETIME NOT NULL,
  expires_at                DATETIME NOT NULL,
  status                    ENUM(
    'COLLECTED', 'TTI_PENDING', 'QUARANTINED_DISCARD', 'AVAILABLE',
    'RESERVED', 'DISPATCHED', 'TRANSFUSED', 'ADVERSE_HOLD', 'EXPIRED'
  ) NOT NULL DEFAULT 'COLLECTED',
  reserved_for_requisition_id BIGINT UNSIGNED NULL,
  reserved_at               DATETIME NULL,
  created_at                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_unit_donor FOREIGN KEY (donor_sub) REFERENCES donor_profiles(cognito_sub),
  CONSTRAINT fk_unit_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_unit_appointment FOREIGN KEY (appointment_id) REFERENCES bb_appointments(appointment_id),
  CONSTRAINT fk_unit_parent FOREIGN KEY (parent_unit_id) REFERENCES bb_blood_units(unit_id),
  INDEX idx_unit_fefo_lock (facility_id, status, abo_group, rh_factor, component_type, expires_at, unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_tti_screenings (
  tti_screening_id      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id               BIGINT UNSIGNED NOT NULL UNIQUE,
  hiv_result            ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  hbv_result            ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  hcv_result            ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  syphilis_result       ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  malaria_result        ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  overall_outcome       ENUM('PENDING', 'PASSED_NON_REACTIVE', 'FAILED_REACTIVE') NOT NULL DEFAULT 'PENDING',
  screened_by_tech1_id  VARCHAR(128) NOT NULL,
  screened_at_tech1     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_by_tech2_id  VARCHAR(128) NULL,
  verified_at_tech2     DATETIME NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tti_unit FOREIGN KEY (unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT chk_tti_dual_tech CHECK (verified_by_tech2_id IS NULL OR verified_by_tech2_id <> screened_by_tech1_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS bb_requisitions (
  requisition_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  requesting_facility_id  BIGINT UNSIGNED NOT NULL,
  supplying_facility_id   BIGINT UNSIGNED NULL,
  requested_by_user_id    VARCHAR(128) NOT NULL,
  patient_code            VARCHAR(64) NOT NULL,
  ward_name               VARCHAR(100) NOT NULL,
  clinical_indication     VARCHAR(255) NOT NULL,
  urgency_tier            ENUM('ROUTINE', 'URGENT', 'EMERGENCY_SOS') NOT NULL,
  abo_group               ENUM('O', 'A', 'B', 'AB') NOT NULL,
  rh_factor               ENUM('POS', 'NEG') NOT NULL,
  component_type          ENUM('WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP') NOT NULL,
  quantity_requested      SMALLINT UNSIGNED NOT NULL,
  quantity_fulfilled      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status                  ENUM('OPEN', 'PARTIALLY_FULFILLED', 'FULFILLED', 'DISPATCHED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
  idempotency_key         VARCHAR(128) NULL,
  requested_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_req_requesting_facility FOREIGN KEY (requesting_facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_req_supplying_facility FOREIGN KEY (supplying_facility_id) REFERENCES bb_facilities(facility_id),
  UNIQUE KEY uq_req_idempotency (requesting_facility_id, idempotency_key),
  INDEX idx_req_status (status, urgency_tier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Donor eligibility fields used by booking and intake rules.
-- Idempotent for MySQL 8.0/8.4 (ADD COLUMN IF NOT EXISTS is not supported in MySQL).
SET @ddl = (SELECT IF(
  COUNT(*) = 0,
  "ALTER TABLE donor_profiles ADD COLUMN eligibility_status ENUM('ELIGIBLE','TEMPORARILY_DEFERRED','PERMANENTLY_DEFERRED') NOT NULL DEFAULT 'ELIGIBLE'",
  "SELECT 'eligibility_status exists'"
) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'donor_profiles' AND COLUMN_NAME = 'eligibility_status');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(
  COUNT(*) = 0,
  "ALTER TABLE donor_profiles ADD COLUMN next_eligible_at DATETIME NULL",
  "SELECT 'next_eligible_at exists'"
) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'donor_profiles' AND COLUMN_NAME = 'next_eligible_at');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl = (SELECT IF(
  COUNT(*) = 0,
  "ALTER TABLE donor_profiles ADD COLUMN biological_sex ENUM('MALE','FEMALE','OTHER') NULL",
  "SELECT 'biological_sex exists'"
) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'donor_profiles' AND COLUMN_NAME = 'biological_sex');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- TTI release gate (deterministic safety invariant).
DROP TRIGGER IF EXISTS trg_bb_blood_units_before_update;
DELIMITER //
CREATE TRIGGER trg_bb_blood_units_before_update
BEFORE UPDATE ON bb_blood_units
FOR EACH ROW
BEGIN
  DECLARE v_overall ENUM('PENDING', 'PASSED_NON_REACTIVE', 'FAILED_REACTIVE');
  DECLARE v_tech1 VARCHAR(128);
  DECLARE v_tech2 VARCHAR(128);

  IF NEW.status IN ('AVAILABLE', 'RESERVED', 'DISPATCHED', 'TRANSFUSED') THEN
    SELECT overall_outcome, screened_by_tech1_id, verified_by_tech2_id
      INTO v_overall, v_tech1, v_tech2
      FROM bb_tti_screenings
     WHERE unit_id = NEW.unit_id
     LIMIT 1;

    IF v_overall IS NULL OR v_overall <> 'PASSED_NON_REACTIVE' THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'SAFETY_VIOLATION: 5-marker TTI PASSED_NON_REACTIVE required.';
    END IF;

    IF v_tech2 IS NULL OR v_tech2 = v_tech1 THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'SAFETY_VIOLATION: Two distinct technicians required for release.';
    END IF;
  END IF;
END//
DELIMITER ;
