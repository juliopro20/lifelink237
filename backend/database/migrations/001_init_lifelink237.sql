-- ============================================================================
-- LifeLink 237: MySQL 8.0 (InnoDB, utf8mb4_0900_ai_ci) Relational Schema
-- Mapped to SRS v2.1 (US-01 through US-15, Law 2010/012 & 2010/013)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS lifelink237_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
USE lifelink237_db;

SET NAMES utf8mb4;
SET time_zone = '+01:00'; -- West Africa Time (Douala / Buea)

-- ----------------------------------------------------------------------------
-- 1. Facilities & Mobile Blood Drives (US-03, US-09, US-14, ISS-01)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_facilities (
  facility_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  facility_code VARCHAR(32) NOT NULL UNIQUE,
  facility_name VARCHAR(160) NOT NULL,
  facility_type ENUM('BLOOD_BANK', 'HOSPITAL', 'MOBILE_DRIVE', 'REGIONAL_HUB') NOT NULL,
  region ENUM('LITTORAL', 'SOUTH_WEST', 'OTHER') NOT NULL,
  city VARCHAR(80) NOT NULL,
  address_line VARCHAR(255) NOT NULL,
  latitude DECIMAL(9, 6) NOT NULL,
  longitude DECIMAL(9, 6) NOT NULL,
  cooldown_male_days SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  cooldown_female_days SMALLINT UNSIGNED NOT NULL DEFAULT 120,
  cooldown_platelet_days SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_fac_region_city (region, city, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_blood_drives (
  drive_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  facility_id BIGINT UNSIGNED NOT NULL,
  drive_title VARCHAR(180) NOT NULL,
  venue_name VARCHAR(180) NOT NULL,
  latitude DECIMAL(9, 6) NOT NULL,
  longitude DECIMAL(9, 6) NOT NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  station_capacity SMALLINT UNSIGNED NOT NULL DEFAULT 6,
  target_units INT UNSIGNED NOT NULL DEFAULT 50,
  status ENUM('DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
  created_by_user_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_drive_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  INDEX idx_drive_status_start (status, start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 2. Users & 5-Role RBAC + Consent Ledger (US-01 Process 1, US-13, Law 2010/013)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_users (
  user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone_e164 VARCHAR(24) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('DONOR', 'PHLEBOTOMIST', 'LAB_TECH', 'HOSPITAL_STAFF', 'ADMIN') NOT NULL DEFAULT 'DONOR',
  account_status ENUM('PENDING_DONOR', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED') NOT NULL DEFAULT 'PENDING_DONOR',
  home_facility_id BIGINT UNSIGNED NULL,
  preferred_locale ENUM('EN', 'FR', 'PCM') NOT NULL DEFAULT 'EN',
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_facility FOREIGN KEY (home_facility_id) REFERENCES bb_facilities(facility_id),
  INDEX idx_users_role_status (role, account_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_consent_logs (
  consent_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  policy_version VARCHAR(32) NOT NULL,
  language_code ENUM('EN', 'FR') NOT NULL,
  consent_scope ENUM('ACCOUNT_PRIVACY', 'DONOR_MEDICAL_KYC', 'SOS_GEOLOCATION') NOT NULL,
  consent_text_sha256 CHAR(64) NOT NULL,
  ip_address_v6 VARCHAR(45) NOT NULL,
  user_agent VARCHAR(255) NOT NULL,
  consented_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_consent_user FOREIGN KEY (user_id) REFERENCES bb_users(user_id),
  INDEX idx_consent_user_scope (user_id, consent_scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 3. Donor Profiles (KYC Process 2) & Screenings / Appointments (US-01..US-05)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_donor_profiles (
  donor_profile_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  date_of_birth DATE NOT NULL,
  biological_sex ENUM('MALE', 'FEMALE') NOT NULL,
  abo_group ENUM('O', 'A', 'B', 'AB', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  rh_factor ENUM('POS', 'NEG', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  medical_history_notes TEXT NULL,
  national_id_s3_front_key VARCHAR(255) NOT NULL,
  national_id_s3_back_key VARCHAR(255) NOT NULL,
  kyc_status ENUM('PENDING_REVIEW', 'VERIFIED', 'REJECTED') NOT NULL DEFAULT 'PENDING_REVIEW',
  kyc_rejection_reason VARCHAR(255) NULL,
  kyc_verified_by BIGINT UNSIGNED NULL,
  kyc_verified_at DATETIME NULL,
  eligibility_status ENUM('ELIGIBLE', 'TEMPORARILY_DEFERRED', 'PERMANENTLY_DEFERRED') NOT NULL DEFAULT 'TEMPORARILY_DEFERRED',
  deferral_reason VARCHAR(255) NULL,
  last_donation_at DATETIME NULL,
  next_eligible_at DATETIME NULL,
  opt_in_sms BOOLEAN NOT NULL DEFAULT TRUE,
  opt_in_email BOOLEAN NOT NULL DEFAULT TRUE,
  opt_in_push BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_dp_user FOREIGN KEY (user_id) REFERENCES bb_users(user_id),
  CONSTRAINT fk_dp_verifier FOREIGN KEY (kyc_verified_by) REFERENCES bb_users(user_id),
  INDEX idx_dp_abo_rh_elig (abo_group, rh_factor, eligibility_status, next_eligible_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_eligibility_screenings (
  screening_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  donor_profile_id BIGINT UNSIGNED NOT NULL,
  screened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recent_illness_or_fever BOOLEAN NOT NULL DEFAULT FALSE,
  recent_travel_risk BOOLEAN NOT NULL DEFAULT FALSE,
  active_medication BOOLEAN NOT NULL DEFAULT FALSE,
  recent_surgery_or_tattoo BOOLEAN NOT NULL DEFAULT FALSE,
  hemoglobin_g_dl DECIMAL(4, 1) NULL,
  systolic_bp SMALLINT UNSIGNED NULL,
  diastolic_bp SMALLINT UNSIGNED NULL,
  outcome ENUM('CLEARED', 'TEMPORARY_DEFERRAL', 'PERMANENT_DEFERRAL') NOT NULL,
  deferred_until DATETIME NULL,
  notes VARCHAR(255) NULL,
  CONSTRAINT fk_scr_donor FOREIGN KEY (donor_profile_id) REFERENCES bb_donor_profiles(donor_profile_id),
  INDEX idx_scr_donor_time (donor_profile_id, screened_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_appointments (
  appointment_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  donor_profile_id BIGINT UNSIGNED NOT NULL,
  facility_id BIGINT UNSIGNED NOT NULL,
  drive_id BIGINT UNSIGNED NULL,
  scheduled_slot_start DATETIME NOT NULL,
  scheduled_slot_end DATETIME NOT NULL,
  status ENUM('BOOKED', 'REMINDER_SENT', 'COMPLETED', 'CANCELLED', 'NO_SHOW') NOT NULL DEFAULT 'BOOKED',
  reminder_24h_sent_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_appt_donor FOREIGN KEY (donor_profile_id) REFERENCES bb_donor_profiles(donor_profile_id),
  CONSTRAINT fk_appt_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_appt_drive FOREIGN KEY (drive_id) REFERENCES bb_blood_drives(drive_id),
  INDEX idx_appt_slot_status (facility_id, scheduled_slot_start, status),
  INDEX idx_appt_reminder (status, scheduled_slot_start, reminder_24h_sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 4. Blood Units (ISBT-128 + Parent-Child Component Lineage) (US-06..US-09)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_blood_units (
  unit_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  isbt128_code VARCHAR(64) NOT NULL UNIQUE,
  parent_unit_id BIGINT UNSIGNED NULL,
  component_type ENUM('WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP') NOT NULL DEFAULT 'WHOLE_BLOOD',
  donor_profile_id BIGINT UNSIGNED NOT NULL,
  facility_id BIGINT UNSIGNED NOT NULL,
  appointment_id BIGINT UNSIGNED NULL,
  phlebotomist_user_id BIGINT UNSIGNED NOT NULL,
  abo_group ENUM('O', 'A', 'B', 'AB', 'PENDING') NOT NULL DEFAULT 'PENDING',
  rh_factor ENUM('POS', 'NEG', 'PENDING') NOT NULL DEFAULT 'PENDING',
  volume_ml SMALLINT UNSIGNED NOT NULL,
  storage_temp_min_c DECIMAL(4, 1) NOT NULL,
  storage_temp_max_c DECIMAL(4, 1) NOT NULL,
  collected_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  status ENUM(
    'COLLECTED',
    'TTI_PENDING',
    'QUARANTINED_DISCARD',
    'AVAILABLE',
    'RESERVED',
    'DISPATCHED',
    'TRANSFUSED',
    'ADVERSE_HOLD',
    'EXPIRED'
  ) NOT NULL DEFAULT 'COLLECTED',
  reserved_for_requisition_id BIGINT UNSIGNED NULL,
  reserved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_unit_parent FOREIGN KEY (parent_unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT fk_unit_donor FOREIGN KEY (donor_profile_id) REFERENCES bb_donor_profiles(donor_profile_id),
  CONSTRAINT fk_unit_facility FOREIGN KEY (facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_unit_appt FOREIGN KEY (appointment_id) REFERENCES bb_appointments(appointment_id),
  CONSTRAINT fk_unit_phleb FOREIGN KEY (phlebotomist_user_id) REFERENCES bb_users(user_id),
  -- Composite index aligned for FEFO + ACID SELECT ... FOR UPDATE SKIP LOCKED
  INDEX idx_unit_fefo_lock (facility_id, status, abo_group, rh_factor, component_type, expires_at, unit_id),
  INDEX idx_unit_parent (parent_unit_id),
  INDEX idx_unit_expiry_sweep (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 5. 5-Marker TTI Screening & Dual-Technician Verification (US-07)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_tti_screenings (
  tti_screening_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id BIGINT UNSIGNED NOT NULL UNIQUE,
  hiv_result ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  hbv_result ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  hcv_result ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  syphilis_result ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  malaria_result ENUM('PENDING', 'NON_REACTIVE', 'REACTIVE') NOT NULL DEFAULT 'PENDING',
  overall_outcome ENUM('PENDING', 'PASSED_NON_REACTIVE', 'FAILED_REACTIVE') NOT NULL DEFAULT 'PENDING',
  screened_by_tech1_id BIGINT UNSIGNED NOT NULL,
  screened_at_tech1 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_by_tech2_id BIGINT UNSIGNED NULL,
  verified_at_tech2 DATETIME NULL,
  CONSTRAINT fk_tti_unit FOREIGN KEY (unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT fk_tti_tech1 FOREIGN KEY (screened_by_tech1_id) REFERENCES bb_users(user_id),
  CONSTRAINT fk_tti_tech2 FOREIGN KEY (verified_by_tech2_id) REFERENCES bb_users(user_id),
  -- Enforce dual-technician sign-off when tech2 is recorded
  CONSTRAINT chk_tti_dual_tech CHECK (
    verified_by_tech2_id IS NULL OR verified_by_tech2_id <> screened_by_tech1_id
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 6. Requisitions, Cross-Matches, Transfusions & Adverse Reactions (US-10..12)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_requisitions (
  requisition_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  requesting_facility_id BIGINT UNSIGNED NOT NULL,
  supplying_facility_id BIGINT UNSIGNED NULL,
  requested_by_user_id BIGINT UNSIGNED NOT NULL,
  patient_code VARCHAR(64) NOT NULL,
  ward_name VARCHAR(100) NOT NULL,
  clinical_indication VARCHAR(255) NOT NULL,
  urgency_tier ENUM('ROUTINE', 'URGENT', 'EMERGENCY_SOS') NOT NULL,
  abo_group ENUM('O', 'A', 'B', 'AB') NOT NULL,
  rh_factor ENUM('POS', 'NEG') NOT NULL,
  component_type ENUM('WHOLE_BLOOD', 'PRBC', 'PLATELETS', 'FFP') NOT NULL,
  quantity_requested SMALLINT UNSIGNED NOT NULL,
  quantity_fulfilled SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('OPEN', 'PARTIALLY_FULFILLED', 'FULFILLED', 'DISPATCHED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_req_req_fac FOREIGN KEY (requesting_facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_req_sup_fac FOREIGN KEY (supplying_facility_id) REFERENCES bb_facilities(facility_id),
  CONSTRAINT fk_req_user FOREIGN KEY (requested_by_user_id) REFERENCES bb_users(user_id),
  INDEX idx_req_urgency_status (urgency_tier, status, requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_cross_matches (
  cross_match_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  requisition_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED NOT NULL,
  performed_by_user_id BIGINT UNSIGNED NOT NULL,
  compatibility ENUM('COMPATIBLE', 'INCOMPATIBLE') NOT NULL,
  cold_box_temp_dispatch_c DECIMAL(4, 1) NULL,
  cold_box_temp_receipt_c DECIMAL(4, 1) NULL,
  courier_reference VARCHAR(100) NULL,
  dispatched_at DATETIME NULL,
  received_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cm_req FOREIGN KEY (requisition_id) REFERENCES bb_requisitions(requisition_id),
  CONSTRAINT fk_cm_unit FOREIGN KEY (unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT fk_cm_user FOREIGN KEY (performed_by_user_id) REFERENCES bb_users(user_id),
  UNIQUE KEY uq_cm_req_unit (requisition_id, unit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_transfusions (
  transfusion_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  unit_id BIGINT UNSIGNED NOT NULL UNIQUE,
  requisition_id BIGINT UNSIGNED NOT NULL,
  administered_by_user_id BIGINT UNSIGNED NOT NULL,
  recipient_ref_code VARCHAR(64) NOT NULL,
  transfused_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  outcome ENUM('SUCCESSFUL', 'ADVERSE_REACTION') NOT NULL DEFAULT 'SUCCESSFUL',
  notes TEXT NULL,
  CONSTRAINT fk_trf_unit FOREIGN KEY (unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT fk_trf_req FOREIGN KEY (requisition_id) REFERENCES bb_requisitions(requisition_id),
  CONSTRAINT fk_trf_user FOREIGN KEY (administered_by_user_id) REFERENCES bb_users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE bb_adverse_reactions (
  reaction_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transfusion_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED NOT NULL,
  reported_by_user_id BIGINT UNSIGNED NOT NULL,
  severity ENUM('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING') NOT NULL,
  clinical_symptoms TEXT NOT NULL,
  sibling_hold_applied BOOLEAN NOT NULL DEFAULT FALSE,
  reported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ar_trf FOREIGN KEY (transfusion_id) REFERENCES bb_transfusions(transfusion_id),
  CONSTRAINT fk_ar_unit FOREIGN KEY (unit_id) REFERENCES bb_blood_units(unit_id),
  CONSTRAINT fk_ar_user FOREIGN KEY (reported_by_user_id) REFERENCES bb_users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------------
-- 7. Append-Only Immutable Audit Logs & Triggers (US-13, Law 2010/012)
-- ----------------------------------------------------------------------------
CREATE TABLE bb_audit_logs (
  audit_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_role VARCHAR(32) NOT NULL DEFAULT 'SYSTEM',
  action_type VARCHAR(80) NOT NULL,
  entity_table VARCHAR(64) NOT NULL,
  record_pk VARCHAR(64) NOT NULL,
  old_value JSON NULL,
  new_value JSON NULL,
  request_id VARCHAR(64) NULL,
  ip_address_v6 VARCHAR(45) NULL,
  occurred_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  INDEX idx_audit_entity_time (entity_table, record_pk, occurred_at),
  INDEX idx_audit_actor_time (actor_user_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

DELIMITER //

-- Prevent UPDATE on bb_audit_logs (enforces append-only immutability at DB engine level)
CREATE TRIGGER trg_bb_audit_logs_no_update
BEFORE UPDATE ON bb_audit_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'IMMUTABILITY_VIOLATION: bb_audit_logs records cannot be modified.';
END//

-- Prevent DELETE on bb_audit_logs
CREATE TRIGGER trg_bb_audit_logs_no_delete
BEFORE DELETE ON bb_audit_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'IMMUTABILITY_VIOLATION: bb_audit_logs records cannot be deleted.';
END//

-- Enforce TTI quarantine & dual-technician release invariants on bb_blood_units
CREATE TRIGGER trg_bb_blood_units_before_update
BEFORE UPDATE ON bb_blood_units
FOR EACH ROW
BEGIN
  DECLARE v_overall ENUM('PENDING', 'PASSED_NON_REACTIVE', 'FAILED_REACTIVE');
  DECLARE v_tech1 BIGINT UNSIGNED;
  DECLARE v_tech2 BIGINT UNSIGNED;

  IF NEW.status IN ('AVAILABLE', 'RESERVED', 'DISPATCHED', 'TRANSFUSED') THEN
    SELECT overall_outcome, screened_by_tech1_id, verified_by_tech2_id
      INTO v_overall, v_tech1, v_tech2
      FROM bb_tti_screenings
     WHERE unit_id = NEW.unit_id
     LIMIT 1;

    IF v_overall IS NULL OR v_overall <> 'PASSED_NON_REACTIVE' THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'SAFETY_VIOLATION: Blood unit cannot enter inventory without PASSED_NON_REACTIVE 5-marker TTI screening.';
    END IF;

    IF v_tech2 IS NULL OR v_tech2 = v_tech1 THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'SAFETY_VIOLATION: Dual-technician verification (two distinct technicians) is required before unit release.';
    END IF;
  END IF;
END//

-- Automatically log every blood unit status transition into bb_audit_logs
CREATE TRIGGER trg_bb_blood_units_after_update
AFTER UPDATE ON bb_blood_units
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status OR OLD.facility_id <> NEW.facility_id THEN
    INSERT INTO bb_audit_logs (
      actor_user_id, actor_role, action_type, entity_table, record_pk, old_value, new_value
    ) VALUES (
      @ll237_actor_user_id,
      COALESCE(@ll237_actor_role, 'APP_SERVICE'),
      'UNIT_STATE_TRANSITION',
      'bb_blood_units',
      CAST(NEW.unit_id AS CHAR),
      JSON_OBJECT('isbt128', OLD.isbt128_code, 'status', OLD.status, 'facility_id', OLD.facility_id),
      JSON_OBJECT('isbt128', NEW.isbt128_code, 'status', NEW.status, 'facility_id', NEW.facility_id, 'expires_at', NEW.expires_at)
    );
  END IF;
END//

DELIMITER ;
