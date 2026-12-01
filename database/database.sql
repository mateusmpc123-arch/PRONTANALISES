-- ============================================================================
-- Prontanálises – Medicina Diagnóstica
-- Script Completo de Instalação do Banco de Dados (MySQL 8 / MariaDB 10.6+)
-- Compatível com Hostinger phpMyAdmin, MySQL CLI e npm run db:migrate
-- Contém apenas estrutura oficial e dados institucionais confirmados.
-- Zero usuários administrativos padrão ou dados fictícios de pacientes.
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;
-- ============================================================================
-- Prontanálises – Medicina Diagnóstica
-- Migration 001: Estrutura Inicial do Banco de Dados (MySQL 8 / MariaDB 10.6+)
-- ============================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) NOT NULL PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  email VARCHAR(191) NOT NULL,
  cpf VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  phone_verified TINYINT(1) NOT NULL DEFAULT 0,
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  mfa_secret VARCHAR(128) NULL,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_cpf (cpf)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profiles (
  user_id VARCHAR(64) NOT NULL PRIMARY KEY,
  full_name VARCHAR(160) NOT NULL,
  phone VARCHAR(40) NULL,
  avatar_url VARCHAR(500) NULL,
  birth_date VARCHAR(20) NULL,
  address VARCHAR(255) NULL,
  city VARCHAR(120) NULL,
  state VARCHAR(80) NULL,
  postal_code VARCHAR(20) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  is_staff TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_roles_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  code VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL,
  UNIQUE KEY uq_permissions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id VARCHAR(64) NOT NULL,
  permission_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  user_id VARCHAR(64) NOT NULL,
  role_id VARCHAR(64) NOT NULL,
  assigned_by VARCHAR(64) NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  mfa_verified TINYINT(1) NOT NULL DEFAULT 0,
  last_active_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sessions_token_hash (token_hash),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_prt_token_hash (token_hash),
  CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS patients (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NULL,
  full_name VARCHAR(160) NOT NULL,
  cpf VARCHAR(20) NULL,
  birth_date VARCHAR(20) NULL,
  phone VARCHAR(40) NULL,
  email VARCHAR(191) NULL,
  insurance_provider_id VARCHAR(64) NULL,
  identity_validated TINYINT(1) NOT NULL DEFAULT 0,
  activation_code_hash VARCHAR(128) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_patients_user (user_id),
  UNIQUE KEY uq_patients_cpf (cpf),
  KEY idx_patients_email (email),
  CONSTRAINT fk_patients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS authorized_dependents (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  guardian_patient_id VARCHAR(64) NOT NULL,
  dependent_patient_id VARCHAR(64) NOT NULL,
  relationship VARCHAR(80) NOT NULL,
  validated_by VARCHAR(64) NULL,
  validated_at DATETIME NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dependents_pair (guardian_patient_id, dependent_patient_id),
  CONSTRAINT fk_dep_guardian FOREIGN KEY (guardian_patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_dep_dependent FOREIGN KEY (dependent_patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_dep_validator FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS specialties (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_specialties_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doctors (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  photo_url VARCHAR(500) NULL,
  specialty_id VARCHAR(64) NULL,
  specialty_label VARCHAR(160) NOT NULL,
  council_register VARCHAR(80) NOT NULL,
  rqe VARCHAR(80) NULL,
  education TEXT NULL,
  experience TEXT NULL,
  biography TEXT NULL,
  available_hours VARCHAR(255) NULL,
  services_performed TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_doctors_slug (slug),
  CONSTRAINT fk_doctors_specialty FOREIGN KEY (specialty_id) REFERENCES specialties(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS services (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  title VARCHAR(191) NOT NULL,
  short_description TEXT NOT NULL,
  full_description TEXT NOT NULL,
  category VARCHAR(120) NOT NULL,
  image_url VARCHAR(500) NULL,
  icon_name VARCHAR(60) NOT NULL DEFAULT 'Stethoscope',
  cta_label VARCHAR(120) NOT NULL DEFAULT 'Veja mais detalhes',
  cta_href VARCHAR(255) NOT NULL DEFAULT '/exames-laboratoriais',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_services_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_categories (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_exam_categories_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_catalog (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(160) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  name VARCHAR(191) NOT NULL,
  short_description TEXT NOT NULL,
  purpose TEXT NOT NULL,
  preparation_instructions TEXT NOT NULL,
  fasting_required VARCHAR(255) NOT NULL,
  sample_type VARCHAR(191) NOT NULL,
  estimated_turnaround VARCHAR(191) NOT NULL,
  availability_info VARCHAR(255) NOT NULL,
  additional_notes TEXT NULL,
  clinically_reviewed TINYINT(1) NOT NULL DEFAULT 1,
  reviewed_by VARCHAR(160) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_catalog_slug (slug),
  CONSTRAINT fk_exam_cat FOREIGN KEY (category_id) REFERENCES exam_categories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_orders (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  protocol_number VARCHAR(80) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  exam_name VARCHAR(255) NOT NULL,
  exam_catalog_id VARCHAR(64) NULL,
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  collected_at DATETIME NULL,
  estimated_delivery_at VARCHAR(40) NULL,
  status VARCHAR(60) NOT NULL DEFAULT 'Solicitado',
  notes TEXT NULL,
  created_by VARCHAR(64) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_exam_orders_protocol (protocol_number),
  KEY idx_exam_orders_patient (patient_id),
  CONSTRAINT fk_eo_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_eo_catalog FOREIGN KEY (exam_catalog_id) REFERENCES exam_catalog(id) ON DELETE SET NULL,
  CONSTRAINT fk_eo_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exam_results (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  exam_order_id VARCHAR(64) NOT NULL,
  patient_id VARCHAR(64) NOT NULL,
  status VARCHAR(60) NOT NULL DEFAULT 'Aguardando validação',
  validated_by VARCHAR(64) NULL,
  validated_at DATETIME NULL,
  released_at DATETIME NULL,
  rectification_reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_exam_results_order (exam_order_id),
  KEY idx_exam_results_patient (patient_id),
  CONSTRAINT fk_er_order FOREIGN KEY (exam_order_id) REFERENCES exam_orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_er_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  CONSTRAINT fk_er_validator FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS result_documents (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  exam_result_id VARCHAR(64) NOT NULL,
  storage_key VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT NOT NULL,
  sha256_hash VARCHAR(64) NOT NULL,
  version_number INT NOT NULL DEFAULT 1,
  uploaded_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_rd_result (exam_result_id),
  CONSTRAINT fk_rd_result FOREIGN KEY (exam_result_id) REFERENCES exam_results(id) ON DELETE CASCADE,
  CONSTRAINT fk_rd_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS result_versions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  exam_result_id VARCHAR(64) NOT NULL,
  version_number INT NOT NULL,
  status VARCHAR(60) NOT NULL,
  changed_by VARCHAR(64) NULL,
  change_reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rv_result FOREIGN KEY (exam_result_id) REFERENCES exam_results(id) ON DELETE CASCADE,
  CONSTRAINT fk_rv_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS signed_download_tokens (
  token_hash VARCHAR(128) NOT NULL PRIMARY KEY,
  result_document_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sdt_doc FOREIGN KEY (result_document_id) REFERENCES result_documents(id) ON DELETE CASCADE,
  CONSTRAINT fk_sdt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS availability (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  service_type VARCHAR(100) NOT NULL,
  doctor_id VARCHAR(64) NULL,
  day_of_week INT NOT NULL,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  slot_minutes INT NOT NULL DEFAULT 30,
  max_per_slot INT NOT NULL DEFAULT 2,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_avail_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blocked_slots (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  block_date VARCHAR(20) NOT NULL,
  start_time VARCHAR(10) NULL,
  end_time VARCHAR(10) NULL,
  doctor_id VARCHAR(64) NULL,
  reason VARCHAR(255) NOT NULL,
  created_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bs_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
  CONSTRAINT fk_bs_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS holidays (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  holiday_date VARCHAR(20) NOT NULL,
  name VARCHAR(160) NOT NULL,
  is_closed TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_holidays_date (holiday_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS appointments (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  protocol_code VARCHAR(80) NOT NULL,
  patient_id VARCHAR(64) NULL,
  patient_name VARCHAR(160) NOT NULL,
  patient_phone VARCHAR(40) NOT NULL,
  patient_email VARCHAR(191) NOT NULL,
  attendance_type VARCHAR(80) NOT NULL,
  exam_or_specialty VARCHAR(191) NOT NULL,
  doctor_id VARCHAR(64) NULL,
  preferred_date VARCHAR(20) NOT NULL,
  preferred_time VARCHAR(10) NOT NULL,
  status VARCHAR(60) NOT NULL DEFAULT 'Aguardando confirmação',
  notes TEXT NULL,
  lgpd_notice_acknowledged TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_appointments_protocol (protocol_code),
  KEY idx_appointments_slot (preferred_date, preferred_time, doctor_id, status),
  KEY idx_appointments_email (patient_email),
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE SET NULL,
  CONSTRAINT fk_appt_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS appointment_status_history (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  appointment_id VARCHAR(64) NOT NULL,
  old_status VARCHAR(60) NULL,
  new_status VARCHAR(60) NOT NULL,
  changed_by VARCHAR(64) NULL,
  reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ash_appt FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
  CONSTRAINT fk_ash_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS insurance_providers (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  logo_url VARCHAR(500) NOT NULL,
  description TEXT NULL,
  is_confirmed TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_insurance_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_categories (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NULL,
  UNIQUE KEY uq_blog_cat_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_tags (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  name VARCHAR(120) NOT NULL,
  UNIQUE KEY uq_blog_tag_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_posts (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(180) NOT NULL,
  title VARCHAR(255) NOT NULL,
  excerpt TEXT NOT NULL,
  content_html MEDIUMTEXT NOT NULL,
  cover_image_url VARCHAR(500) NULL,
  category_id VARCHAR(64) NULL,
  author_name VARCHAR(160) NOT NULL,
  technical_reviewer VARCHAR(160) NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  comments_enabled TINYINT(1) NOT NULL DEFAULT 0,
  meta_title VARCHAR(255) NULL,
  meta_description TEXT NULL,
  published_at DATETIME NULL,
  scheduled_for DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_blog_posts_slug (slug),
  KEY idx_blog_posts_status (status),
  CONSTRAINT fk_bp_cat FOREIGN KEY (category_id) REFERENCES blog_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_post_tags (
  post_id VARCHAR(64) NOT NULL,
  tag_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (post_id, tag_id),
  CONSTRAINT fk_bpt_post FOREIGN KEY (post_id) REFERENCES blog_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_bpt_tag FOREIGN KEY (tag_id) REFERENCES blog_tags(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_post_versions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  post_id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  content_html MEDIUMTEXT NOT NULL,
  saved_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bpv_post FOREIGN KEY (post_id) REFERENCES blog_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_bpv_user FOREIGN KEY (saved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  url VARCHAR(500) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  alt_text VARCHAR(255) NULL,
  uploaded_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_media_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pages (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(120) NOT NULL,
  title VARCHAR(191) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'published',
  meta_title VARCHAR(255) NULL,
  meta_description TEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pages_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS page_sections (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  page_id VARCHAR(64) NOT NULL,
  section_key VARCHAR(80) NOT NULL,
  title VARCHAR(255) NOT NULL,
  subtitle VARCHAR(255) NULL,
  body TEXT NULL,
  cta_primary_label VARCHAR(120) NULL,
  cta_primary_href VARCHAR(255) NULL,
  cta_secondary_label VARCHAR(120) NULL,
  cta_secondary_href VARCHAR(255) NULL,
  image_url VARCHAR(500) NULL,
  extra_json TEXT NULL,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ps_page FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS page_versions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  page_id VARCHAR(64) NOT NULL,
  snapshot_json MEDIUMTEXT NOT NULL,
  saved_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pv_page FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE,
  CONSTRAINT fk_pv_user FOREIGN KEY (saved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS banners (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  subtitle VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  image_url VARCHAR(500) NULL,
  cta_primary_label VARCHAR(120) NOT NULL,
  cta_primary_href VARCHAR(255) NOT NULL,
  cta_secondary_label VARCHAR(120) NOT NULL,
  cta_secondary_href VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS menus (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  location VARCHAR(40) NOT NULL,
  label VARCHAR(120) NOT NULL,
  href VARCHAR(255) NOT NULL,
  is_external TINYINT(1) NOT NULL DEFAULT 0,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_settings (
  `key` VARCHAR(80) NOT NULL PRIMARY KEY,
  `value` TEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_messages (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(191) NOT NULL,
  phone VARCHAR(40) NULL,
  subject VARCHAR(191) NOT NULL,
  message TEXT NOT NULL,
  consent_accepted TINYINT(1) NOT NULL DEFAULT 1,
  status VARCHAR(40) NOT NULL DEFAULT 'Novo',
  assigned_to VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cm_user FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  title VARCHAR(191) NOT NULL,
  body TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS privacy_requests (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  protocol_code VARCHAR(80) NOT NULL,
  requester_name VARCHAR(160) NOT NULL,
  requester_email VARCHAR(191) NOT NULL,
  requester_phone VARCHAR(40) NULL,
  request_type VARCHAR(120) NOT NULL,
  details TEXT NOT NULL,
  legal_basis_note TEXT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Recebida',
  handled_by VARCHAR(64) NULL,
  response_notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pr_protocol (protocol_code),
  CONSTRAINT fk_pr_user FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consent_records (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  subject_identifier VARCHAR(191) NOT NULL,
  purpose VARCHAR(255) NOT NULL,
  legal_basis VARCHAR(255) NOT NULL,
  preferences_json TEXT NULL,
  granted TINYINT(1) NOT NULL DEFAULT 1,
  revoked_at DATETIME NULL,
  ip_hash VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(64) NULL,
  user_email VARCHAR(191) NULL,
  operation_type VARCHAR(80) NOT NULL,
  resource VARCHAR(255) NOT NULL,
  outcome VARCHAR(30) NOT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  metadata_json TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_op (operation_type),
  KEY idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS integrations (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  is_enabled TINYINT(1) NOT NULL DEFAULT 0,
  endpoint_url VARCHAR(500) NULL,
  config_json TEXT NULL,
  documentation TEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_integrations_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS security_events (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  severity VARCHAR(20) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  ip_address VARCHAR(64) NULL,
  resolved TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backups (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  size_bytes INT NOT NULL,
  sha256_hash VARCHAR(64) NOT NULL,
  encrypted TINYINT(1) NOT NULL DEFAULT 1,
  created_by VARCHAR(64) NULL,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- Prontanálises – Medicina Diagnóstica
-- Migration 002: Dados Institucionais Confirmados (Sem senhas padrão ou dados fictícios)
-- ============================================================================

SET NAMES utf8mb4;

INSERT IGNORE INTO roles (id, slug, name, description, is_staff) VALUES
('role-superadmin', 'superadmin', 'Superadministrador', 'Gerencia configurações técnicas, usuários, permissões e integrações sem acesso irrestrito aos laudos.', 1),
('role-admin-inst', 'admin_institucional', 'Administrador institucional', 'Gerencia páginas, banners, menus, serviços, informações institucionais e configurações do site.', 1),
('role-blog-editor', 'editor_blog', 'Editor de blog', 'Cria, edita e publica conteúdos editoriais. Sem acesso a dados de pacientes ou laudos.', 1),
('role-receptionist', 'recepcionista', 'Recepcionista', 'Gerencia solicitações de atendimento, agendamentos e dados cadastrais necessários ao atendimento.', 1),
('role-lab-op', 'operador_laboratorial', 'Operador laboratorial', 'Registra exames e envia documentos laboratoriais conforme permissões profissionais.', 1),
('role-tech-resp', 'responsavel_tecnico', 'Responsável técnico', 'Confere e autoriza a disponibilização de resultados laboratoriais conforme atribuições legais.', 1),
('role-privacy', 'responsavel_privacidade', 'Responsável por privacidade', 'Gerencia solicitações de titulares, registros de tratamento e conformidade LGPD.', 1),
('role-patient', 'paciente', 'Paciente', 'Acessa exclusivamente seus próprios resultados, agendamentos e dados cadastrais.', 0);

INSERT IGNORE INTO permissions (id, code, description) VALUES
('perm-cms', 'cms:manage', 'Gerenciar páginas, banners, menus e configurações visuais'),
('perm-blog', 'blog:manage', 'Criar, editar e publicar artigos do blog'),
('perm-exams-cat', 'exams:catalog', 'Gerenciar catálogo de exames e especialidades'),
('perm-doctors', 'doctors:manage', 'Gerenciar corpo clínico e convênios'),
('perm-appointments', 'appointments:manage', 'Gerenciar agendamentos, horários e feriados'),
('perm-patients-basic', 'patients:basic', 'Visualizar dados cadastrais necessários ao atendimento'),
('perm-lab-upload', 'results:upload', 'Registrar pedidos e enviar laudos laboratoriais'),
('perm-lab-validate', 'results:validate', 'Validar e liberar laudos laboratoriais'),
('perm-users', 'users:manage', 'Gerenciar usuários, perfis e permissões'),
('perm-integrations', 'integrations:manage', 'Gerenciar integrações técnicas e SEO'),
('perm-lgpd', 'lgpd:manage', 'Gerenciar solicitações de titulares e eventos LGPD'),
('perm-audit', 'audit:read', 'Visualizar logs de auditoria e segurança'),
('perm-backups', 'backups:manage', 'Gerar e restaurar backups criptografados'),
('perm-messages', 'messages:manage', 'Gerenciar mensagens de contato recebidas');

INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES
('role-superadmin', 'perm-cms'), ('role-superadmin', 'perm-blog'), ('role-superadmin', 'perm-exams-cat'),
('role-superadmin', 'perm-doctors'), ('role-superadmin', 'perm-appointments'), ('role-superadmin', 'perm-users'),
('role-superadmin', 'perm-integrations'), ('role-superadmin', 'perm-lgpd'), ('role-superadmin', 'perm-audit'),
('role-superadmin', 'perm-backups'), ('role-superadmin', 'perm-messages'),
('role-admin-inst', 'perm-cms'), ('role-admin-inst', 'perm-blog'), ('role-admin-inst', 'perm-exams-cat'),
('role-admin-inst', 'perm-doctors'), ('role-admin-inst', 'perm-integrations'), ('role-admin-inst', 'perm-messages'),
('role-blog-editor', 'perm-blog'),
('role-receptionist', 'perm-appointments'), ('role-receptionist', 'perm-patients-basic'), ('role-receptionist', 'perm-messages'),
('role-lab-op', 'perm-exams-cat'), ('role-lab-op', 'perm-patients-basic'), ('role-lab-op', 'perm-lab-upload'),
('role-tech-resp', 'perm-exams-cat'), ('role-tech-resp', 'perm-lab-upload'), ('role-tech-resp', 'perm-lab-validate'),
('role-privacy', 'perm-lgpd'), ('role-privacy', 'perm-audit');

INSERT IGNORE INTO site_settings (`key`, `value`) VALUES
('company_name', 'Prontanálises – Medicina Diagnóstica'),
('segment', 'Laboratório de análises clínicas e consultas médicas'),
('address', 'Av. Capitão Silvio, 61 B – Centro'),
('city', 'São Miguel do Guaporé'),
('state', 'Rondônia'),
('state_abbr', 'RO'),
('postal_code', '76932-000'),
('country', 'Brasil'),
('phone_primary', '(69) 3642-2029'),
('phone_whatsapp', '(69) 99311-0907'),
('whatsapp_url', 'https://wa.me/556936422029'),
('email', 'prontanalises@gmail.com'),
('opening_hours', 'Segunda-feira a Sábado, das 06h30 às 17h00'),
('opening_hours_detail', 'Segunda a Sexta: 06h30 às 17h00 | Sábado: 06h30 às 12h00'),
('results_portal_url', 'https://www.laboratorioprontanalises.com.br/'),
('results_mode', 'external'),
('instagram_url', 'https://www.instagram.com/prontanalises/'),
('facebook_url', 'https://www.facebook.com/profile.php?id=100090144604353'),
('logo_url', '/images/original/pront-hor-2.png'),
('favicon_url', '/images/original/ICON-PRONT.png'),
('primary_color', '#26256c'),
('ink_color', '#0c171a'),
('surface_tint', '#f2f7f5'),
('font_family', 'Rethink Sans'),
('cnpj', ''),
('technical_director', ''),
('counter_exams', ''),
('counter_years', ''),
('counter_patients', ''),
('seo_title', 'Prontanálises Medicina Diagnóstica | Exames e Consultas em São Miguel do Guaporé – RO'),
('seo_description', 'A Prontanálises Medicina Diagnóstica oferece exames laboratoriais e consultas médicas em São Miguel do Guaporé, Rondônia. Agende seu atendimento e acesse seus resultados com segurança.'),
('gsc_verification', ''),
('map_lat', '-11.6939'),
('map_lng', '-62.7192'),
('pncq_certified_note', 'Controle de Qualidade PNCQ · Plantão 24h · Coletas Domiciliar, Hospitalar e Empresarial');

INSERT IGNORE INTO menus (id, location, label, href, is_external, is_visible, sort_order) VALUES
('menu-1', 'header', 'Início', '/', 0, 1, 1),
('menu-2', 'header', 'Sobre nós', '/sobre-nos', 0, 1, 2),
('menu-3', 'header', 'Exames laboratoriais', '/exames-laboratoriais', 0, 1, 3),
('menu-4', 'header', 'Consultas médicas', '/consultas-medicas', 0, 1, 4),
('menu-5', 'header', 'Corpo clínico', '/corpo-clinico', 0, 1, 5),
('menu-6', 'header', 'Convênios', '/convenios', 0, 1, 6),
('menu-7', 'header', 'Blog e notícias', '/blog', 0, 1, 7),
('menu-8', 'header', 'Contato', '/contato', 0, 1, 8),
('menu-9', 'header', 'Área do paciente', '/portal-do-paciente', 0, 1, 9);

INSERT IGNORE INTO banners (id, title, subtitle, description, image_url, cta_primary_label, cta_primary_href, cta_secondary_label, cta_secondary_href, is_active, sort_order) VALUES
('banner-home-1', 'Diagnósticos rápidos e confiáveis', 'Exames com segurança, rapidez e acompanhamento profissional.', 'Na Prontanálises Medicina Diagnóstica, trabalhamos para oferecer um atendimento humanizado, com qualidade e cuidado em todas as etapas.', '/images/original/Image-1-1.png', 'Agendar exame', '/agendar', 'Ver resultados', '/resultados-de-exames', 1, 1);

INSERT IGNORE INTO pages (id, slug, title, status, meta_title, meta_description) VALUES
('page-home', 'home', 'Página Inicial', 'published', 'Prontanálises Medicina Diagnóstica | Exames e Consultas em São Miguel do Guaporé – RO', 'Exames laboratoriais, consultas médicas, ultrassonografia e exames ocupacionais em São Miguel do Guaporé – RO.'),
('page-sobre', 'sobre-nos', 'Sobre Nós', 'published', 'Sobre a Prontanálises Medicina Diagnóstica | São Miguel do Guaporé – RO', 'Conheça a história, os valores, o controle de qualidade PNCQ e os diferenciais da Prontanálises Medicina Diagnóstica.');

INSERT IGNORE INTO page_sections (id, page_id, section_key, title, subtitle, body, cta_primary_label, cta_primary_href, cta_secondary_label, cta_secondary_href, image_url, extra_json, is_visible, sort_order) VALUES
('sec-cards', 'page-home', 'service_cards', 'Atendimento integrado para sua saúde', 'Três pilares de cuidado', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1, 1),
('sec-about', 'page-home', 'about_us', 'Cuidando da sua saúde com tecnologia, precisão e atendimento humanizado.', 'Sobre nós', 'A Prontanálises Medicina Diagnóstica atua na realização de exames laboratoriais e consultas médicas, oferecendo serviços voltados à prevenção, ao diagnóstico e ao acompanhamento da saúde.\n\nNosso compromisso é proporcionar uma experiência de atendimento acolhedora, com responsabilidade, qualidade e respeito aos nossos pacientes.\n\nValorizamos o cuidado individualizado, a segurança das informações e o aprimoramento contínuo dos nossos serviços.', 'Conheça nossa história', '/sobre-nos', NULL, NULL, '/images/original/63-600x525.jpg', '["Atendimento humanizado","Tecnologia laboratorial","Cuidado profissional","Segurança das informações","Compromisso com a qualidade"]', 1, 2),
('sec-services', 'page-home', 'our_services', 'Sua saúde em boas mãos.', 'Nossos serviços', 'Diagnósticos completos com controle de qualidade PNCQ, coletas domiciliar, hospitalar e empresarial, além de plantão 24h.', NULL, NULL, NULL, NULL, NULL, NULL, 1, 3),
('sec-diff', 'page-home', 'differentials', 'Excelência em diagnósticos e cuidado com você.', 'Diferenciais', 'Atuamos com rigor técnico, acolhimento e proteção rigorosa das informações clínicas em todas as etapas do atendimento.', NULL, NULL, NULL, NULL, NULL, '["Atendimento acolhedor","Profissionais qualificados","Facilidade de agendamento","Acesso digital aos resultados","Privacidade e proteção de dados","Compromisso com a saúde"]', 1, 4),
('sec-cta', 'page-home', 'booking_cta', 'Precisa realizar exames ou consultas médicas?', 'Agendamento', 'Entre em contato com nossa equipe e encontre as informações necessárias para agendar seu atendimento.', 'Agendar atendimento', '/agendar', 'Falar com nossa equipe', '/contato', NULL, NULL, 1, 5),
('sec-blog', 'page-home', 'blog_feed', 'Blog & Notícias', 'Conteúdo informativo', 'Orientações sobre preparo de exames, prevenção e cuidados com a saúde.', 'Ver todos os artigos', '/blog', NULL, NULL, NULL, NULL, 1, 6),
('sec-convenios', 'page-home', 'insurance_list', 'Convênios e Parcerias', 'Convênios atendidos', 'Tecnologia, precisão e cuidado profissional para acompanhar sua saúde com segurança.', 'Ver convênios', '/convenios', NULL, NULL, NULL, NULL, 1, 7),
('sec-location', 'page-home', 'location_map', 'Onde estamos em São Miguel do Guaporé', 'Localização', 'Av. Capitão Silvio, 61 B – Centro, São Miguel do Guaporé – RO, CEP 76932-000.', 'Traçar rota', 'https://www.google.com/maps/dir/?api=1&destination=Av.+Capit%C3%A3o+Silvio,+61+B,+S%C3%A3o+Miguel+do+Guapor%C3%A9,+RO,+76932-000', NULL, NULL, NULL, NULL, 1, 8);

INSERT IGNORE INTO services (id, slug, title, short_description, full_description, category, image_url, icon_name, cta_label, cta_href, is_active, sort_order) VALUES
('srv-lab', 'exames-laboratoriais', 'Exames Laboratoriais', 'Análises clínicas com precisão, controle de qualidade PNCQ e coletas domiciliar, hospitalar e para empresas.', 'Os exames laboratoriais desempenham um papel fundamental na prevenção, diagnóstico e acompanhamento de diversas doenças. Realizamos análises de sangue, urina, fezes, exames hormonais, toxicológicos e biópsias com agilidade e segurança.', 'Exames laboratoriais', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'FlaskConical', 'Conhecer exames', '/exames-laboratoriais', 1, 1),
('srv-med', 'consultas-medicas', 'Consultas Médicas', 'Atendimento médico qualificado para avaliação clínica, check-up, pré-operatório e orientações preventivas.', 'Manter a saúde em dia começa com a consulta médica. Nossa equipe realiza avaliação individualizada, interpretação de exames, check-ups preventivos e acompanhamento médico contínuo.', 'Consultas médicas', '/images/original/63-600x525.jpg', 'Stethoscope', 'Conhecer consultas', '/consultas-medicas', 1, 2),
('srv-usg', 'ultrassonografia-e-imagem', 'Ultrassonografia e Diagnóstico Gráfico', 'Exames de ultrassonografia com e sem Doppler, Eletrocardiograma (ECG), Eletroencefalograma (EEG) e Espirometria.', 'Contamos com estrutura para exames diagnósticos essenciais: ultrassonografia obstétrica, abdominal, tireóide e Doppler, além de ECG, EEG com mapeamento cerebral, espirometria, audiometria e acuidade visual.', 'Diagnóstico por imagem e gráfico', '/images/original/17GB05B68152IlEwCXAU-1275x795.jpg', 'Activity', 'Ver exames diagnósticos', '/exames-laboratoriais', 1, 3);

INSERT IGNORE INTO specialties (id, slug, name, description, is_active, sort_order) VALUES
('spec-clinica', 'clinica-medica', 'Clínica Médica', 'Consultas de rotina, check-up, interpretação de exames, avaliação pré-operatória, saúde ocupacional e prevenção.', 1, 1),
('spec-usg', 'ultrassonografia', 'Ultrassonografia', 'Exames de ultrassonografia obstétrica, abdominal, pélvica, mamária, próstata, tireóide e estudos com Doppler.', 1, 2);

INSERT IGNORE INTO doctors (id, slug, full_name, photo_url, specialty_id, specialty_label, council_register, rqe, education, experience, biography, available_hours, services_performed, is_active) VALUES
('doc-sara', 'dra-sara-r-timm', 'Dra. Sara R. Timm', '/images/original/01.png', 'spec-usg', 'Ultrassonografia', 'CRM/RO 5908', '', '', '', 'Médica responsável pela realização de exames de ultrassonografia diagnóstica na Prontanálises Medicina Diagnóstica.', 'Mediante agendamento prévio', 'Obstétrica 1º, 2º e 3º trimestres; Transvaginal; Abdômen Total; Vias Urinárias; Mamária; Próstata; Tireóide (com e sem Doppler); Região Axilar; Rins e Vias Urinárias; Parede Abdominal; Região Inguinal; Bolsa Testicular (com e sem Doppler); Pelve Feminina; Partes Moles (cisto, lipoma).', 1),
('doc-ketury', 'dra-ketury-naiara', 'Dra. Kétury Naiara', '/images/original/06.png', 'spec-clinica', 'Clínica Médica', 'CRM/RO 9381', '', '', '', 'Médica atuante em consultas de rotina, check-up preventivo, avaliação pré-operatória e interpretação clínica de exames laboratoriais.', 'Segunda a Sábado, mediante agendamento', 'Consulta de Rotina; Check-up; Atestado de Saúde Ocupacional; Prescrições Médicas; Interpretação e Análise de Exames; Avaliação Pré-Operatória; Consultas Preventivas (Câncer de Colo de Útero e Próstata).', 1);

INSERT IGNORE INTO exam_categories (id, slug, name, description, is_active, sort_order) VALUES
('cat-hem', 'hematologia', 'Hematologia', 'Avaliação das células sanguíneas e tipagem sanguínea.', 1, 1),
('cat-bio', 'bioquimica', 'Bioquímica', 'Glicemia, perfil lipídico, função renal e hepática.', 1, 2),
('cat-hor', 'hormonios', 'Hormônios e Preventivos', 'Avaliações hormonais e exames preventivos como PSA.', 1, 3),
('cat-uri', 'urinalise', 'Urinálise', 'Exames de urina para detecção de infecções e avaliação renal.', 1, 4),
('cat-tox', 'toxicologia-biopsias', 'Toxicológicos e Biópsias', 'Exames toxicológicos e análises anatomopatológicas.', 1, 5),
('cat-img', 'ultrassonografia', 'Ultrassonografia', 'Exames de imagem por ultrassom com e sem Doppler.', 1, 6),
('cat-graf', 'cardiologia-neurologia', 'Cardiologia e Neurologia (Gráficos)', 'Eletrocardiograma (ECG) e Eletroencefalograma (EEG).', 1, 7),
('cat-ocu', 'medicina-ocupacional', 'Pneumologia e Ocupacionais', 'Espirometria, Audiometria, Acuidade Visual, Admissional, Demissional e Periódico.', 1, 8);

INSERT IGNORE INTO exam_catalog (id, slug, category_id, name, short_description, purpose, preparation_instructions, fasting_required, sample_type, estimated_turnaround, availability_info, additional_notes, clinically_reviewed, reviewed_by, is_active) VALUES
('ex-hemograma', 'hemograma-completo', 'cat-hem', 'Hemograma Completo', 'Avalia os glóbulos vermelhos, glóbulos brancos e plaquetas no sangue.', 'Auxiliar no diagnóstico e acompanhamento de anemias, infecções, inflamações e alterações hematológicas.', 'Não requer preparo especial. Hidrate-se normalmente antes da coleta.', 'Não obrigatório (dispensa jejum na maioria dos casos; confirme se houver outros exames associados)', 'Sangue total (coleta venosa)', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30 (coleta na unidade, domiciliar ou hospitalar)', 'Não suspenda medicamentos de uso contínuo sem orientação médica.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-tipagem', 'tipagem-sanguinea', 'cat-hem', 'Tipagem Sanguínea (ABO/Rh)', 'Identifica o grupo sanguíneo ABO e o fator Rh.', 'Determinação do tipo sanguíneo para acompanhamento pré-natal, pré-operatório e histórico clínico.', 'Não exige preparo especial.', 'Não exige jejum', 'Sangue total', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Apresentar documento oficial com foto no atendimento.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-glicemia', 'glicemia', 'cat-bio', 'Glicemia', 'Mede o nível de açúcar (glicose) circulante no sangue.', 'Prevenção, rastreamento e acompanhamento de diabetes mellitus e alterações metabólicas.', 'Evitar ingestão calórica e bebidas açucaradas durante o período de jejum. Água pura pode ser ingerida normalmente.', 'Jejum habitual de 8 a 12 horas, conforme pedido médico', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Não suspenda medicamentos em uso sem orientação do seu médico.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-lipidograma', 'colesterol-e-triglicerideos', 'cat-bio', 'Colesterol Total, Frações e Triglicerídeos', 'Avalia os níveis de colesterol total, HDL, LDL e triglicerídeos para saúde cardiovascular.', 'Prevenção de risco cardiovascular e acompanhamento metabólico.', 'Manter alimentação habitual nos dias anteriores, evitar bebidas alcoólicas nas 72 horas prévias quando aplicável e confirmar orientação de jejum com a equipe.', 'Conforme solicitação médica (tradicionalmente 8 a 12 horas ou sem jejum segundo critério clínico)', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Nunca interrompa medicações contínuas sem orientação médica.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-renal-hepatica', 'funcao-renal-e-hepatica', 'cat-bio', 'Função Renal e Hepática', 'Avalia marcadores do funcionamento dos rins e do fígado.', 'Investigação preventiva e acompanhamento de tratamentos clínicos.', 'Confirmar com a recepção caso haja combinação com exames que exijam jejum.', 'Jejum recomendado de 8 horas quando associado a perfil metabólico', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Informe medicamentos em uso no momento da coleta.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-hormonios', 'exames-hormonais', 'cat-hor', 'Exames Hormonais', 'Dosagem de hormônios para avaliação do equilíbrio endócrino e metabólico.', 'Avaliação da função tireoidiana, saúde reprodutiva, metabólica e acompanhamento clínico.', 'Alguns exames hormonais devem ser colhidos preferencialmente no início da manhã. Confirme orientações específicas no agendamento.', 'Variável conforme o hormônio solicitado', 'Sangue venoso', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, a partir das 06h30', 'Informe uso de reposições hormonais ou medicamentos contínuos.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-urina', 'exames-de-urina', 'cat-uri', 'Exames de Urina', 'Análise física, química e microscópica da urina.', 'Identificação de infecções urinárias, alterações renais e metabólicas.', 'Realizar higiene íntima prévia e coletar preferencialmente o jato médio da primeira urina da manhã ou conforme orientação da equipe.', 'Não exige jejum', 'Urina (frasco estéril fornecido pelo laboratório)', 'Conforme protocolo laboratorial da unidade', 'Segunda a Sábado, das 06h30 às 17h00', 'Entregar a amostra o quanto antes ao laboratório após a coleta.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-toxicologico', 'exames-toxicologicos', 'cat-tox', 'Exames Toxicológicos', 'Análise laboratorial toxicológica para finalidades ocupacionais ou regulatórias.', 'Atendimento a exigências trabalhistas, renovação de CNH e medicina do trabalho.', 'Levar documento oficial com foto e CNH (quando aplicável). Não é necessário jejum.', 'Não exige jejum', 'Amostra biológica conforme protocolo oficial', 'Conforme prazo do laboratório de referência', 'Segunda a Sábado, com agendamento', 'Consulte valores e prazos diretamente com nossa recepção.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-biopsias', 'biopsias', 'cat-tox', 'Biópsias (Anatomopatológico)', 'Recebimento e encaminhamento diagnóstico de amostras para estudo anatomopatológico.', 'Investigação diagnóstica celular e tecidual.', 'Apresentar pedido médico detalhado e amostra devidamente identificada no frasco apropriado.', 'Não aplicável', 'Fragmento tecidual / amostra específica', 'Conforme complexidade da análise', 'Segunda a Sábado, das 06h30 às 17h00', 'Entrar em contato com a equipe para orientações de acondicionamento.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-usg', 'ultrassonografia-diagnostica', 'cat-img', 'Ultrassonografia (Geral e com Doppler)', 'Exames de ultrassonografia obstétrica (1º, 2º e 3º), transvaginal, abdômen total, vias urinárias, mamária, próstata, tireóide, partes moles e Doppler.', 'Avaliação anatômica e funcional não invasiva por ultrassom.', 'Exames de abdômen total requerem jejum e bexiga cheia; vias urinárias/próstata/pelve requerem ingestão prévia de água. Confirme no agendamento.', 'Variável conforme região examinada (abdômen exige jejum)', 'Exame de imagem realizado em consultório', 'Entrega imediata ou conforme avaliação médica', 'Mediante agendamento com a Dra. Sara R. Timm (CRM/RO 5908)', 'Levar exames de imagem anteriores relacionados, se possuir.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-ecg', 'eletrocardiograma-ecg', 'cat-graf', 'Eletrocardiograma (ECG)', 'Avalia a atividade elétrica do coração de forma rápida e indolor.', 'Avaliação cardiológica preventiva, pré-operatória e ocupacional.', 'Evitar uso de cremes ou óleos na região do tórax no dia do exame. Usar roupas confortáveis.', 'Não exige jejum', 'Exame gráfico cardiológico', 'Conforme emissão do laudo', 'Mediante agendamento e disponibilidade na unidade', 'Não suspenda medicamentos cardiológicos sem orientação médica.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-eeg', 'eletroencefalograma-eeg', 'cat-graf', 'Eletroencefalograma (EEG)', 'Avalia a atividade elétrica cerebral, com mapeamento cerebral e finalidade ocupacional.', 'Investigação neurológica e exames ocupacionais específicos.', 'Lavar os cabelos na noite anterior ou no dia do exame apenas com xampu neutro, sem cremes, gel ou condicionador, e manter cabelos secos.', 'Não exige jejum', 'Exame gráfico neurológico', 'Conforme emissão do laudo', 'Mediante agendamento prévio', 'Não suspenda medicações de uso contínuo sem autorização do médico solicitante.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-espirometria', 'espirometria', 'cat-ocu', 'Espirometria (com Broncodilatador e Ocupacional)', 'Avalia a capacidade respiratória e a função pulmonar.', 'Diagnóstico respiratório e acompanhamento em saúde ocupacional.', 'Evitar refeições muito volumosas, café ou chá preto nas horas que antecedem o exame. Siga orientações da equipe sobre broncodilatadores apenas se prescrito pelo médico.', 'Não exige jejum', 'Exame funcional respiratório', 'Conforme emissão do laudo', 'Mediante agendamento prévio', 'Em caso de dúvidas sobre uso de bombinhas/inaladores, consulte seu médico antes do exame.', 1, 'Equipe Técnica Prontanálises', 1),
('ex-ocupacionais', 'exames-ocupacionais-audiometria-acuidade', 'cat-ocu', 'Exames Ocupacionais (Admissional, Demissional, Periódico, Audiometria e Acuidade Visual)', 'Bateria completa para saúde do trabalhador e empresas parceiras.', 'Emissão de avaliações ocupacionais admissionais, demissionais, periódicas, audiometria e acuidade visual.', 'Para audiometria, recomenda-se repouso auditivo de 14 horas antes do exame. Levar documento com foto e guia empresarial.', 'Não exige jejum (exceto se combinado com glicemia)', 'Avaliação clínica e ocupacional', 'Conforme protocolo ocupacional', 'Atendimento para empresas e colaboradores mediante agendamento', 'Realizamos coletas e atendimento voltado a empresas.', 1, 'Equipe Técnica Prontanálises', 1);

INSERT IGNORE INTO insurance_providers (id, name, slug, logo_url, description, is_confirmed, is_active, sort_order) VALUES
('conv-astir', 'ASTIR', 'astir', '/images/original/ASTIR-1.png', 'Associação Tiradentes — convênio confirmado na Prontanálises.', 1, 1, 1),
('conv-ad', 'Assembleia de Deus', 'assembleia-de-deus', '/images/original/LogotipoAD.png', 'Parceria e convênio institucional confirmado.', 1, 1, 2),
('conv-sttr', 'STTR', 'sttr', '/images/original/STTR-OK.png', 'Sindicato dos Trabalhadores e Trabalhadoras Rurais — convênio confirmado.', 1, 1, 3),
('conv-cimcero', 'CIMCERO', 'cimcero', '/images/original/logo_footer.png', 'Consórcio Intermunicipal da Região Centro-Leste de Rondônia — convênio confirmado.', 1, 1, 4);

INSERT IGNORE INTO blog_categories (id, slug, name, description) VALUES
('bcat-exames', 'exames', 'Exames', 'Orientações sobre preparo, coleta e importância dos exames laboratoriais.'),
('bcat-prevencao', 'prevencao-e-saude', 'Prevenção e Saúde', 'Artigos informativos sobre prevenção, check-up e consultas médicas.');

INSERT IGNORE INTO blog_posts (id, slug, title, excerpt, content_html, cover_image_url, category_id, author_name, technical_reviewer, status, comments_enabled, meta_title, meta_description, published_at) VALUES
('post-rotina', 'por-que-fazer-exames-de-rotina-pode-salvar-sua-vida', 'Por que fazer exames de rotina pode salvar sua vida?', 'Cuidar da saúde vai muito além de procurar um médico apenas quando surgem sintomas. Os exames de rotina são fundamentais para prevenir doenças e garantir qualidade de vida.', '<p>Cuidar da saúde vai muito além de procurar um médico apenas quando surgem sintomas. Os exames de rotina são fundamentais para prevenir doenças e garantir qualidade de vida.</p>\n<p>Muitas doenças se desenvolvem de forma silenciosa, como diabetes, colesterol alto e problemas hormonais. Quando descobertas cedo, as chances de tratamento são muito maiores e mais eficazes.</p>\n<h3>O que são exames de rotina?</h3>\n<p>São exames realizados periodicamente para avaliar o funcionamento do organismo, mesmo quando a pessoa aparentemente está saudável.</p>\n<h3>Quais são os principais exames?</h3>\n<ul><li>Hemograma completo</li><li>Glicemia (açúcar no sangue)</li><li>Colesterol e triglicerídeos</li><li>Exames hormonais</li><li>Função renal e hepática</li></ul>\n<h3>De quanto em quanto tempo fazer?</h3>\n<p>O ideal é realizar pelo menos uma vez por ano, mas isso pode variar de acordo com a idade, histórico familiar e orientação médica.</p>\n<h3>Por que isso é tão importante?</h3>\n<p>Porque identificar um problema no início pode evitar complicações graves no futuro. Cuide da sua saúde hoje. Agende seus exames na Prontanálises e tenha mais tranquilidade para viver bem.</p>', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'Revisão Técnica Prontanálises', 'published', 0, 'Por que fazer exames de rotina pode salvar sua vida? | Prontanálises', 'Cuidar da saúde vai muito além de procurar um médico apenas quando surgem sintomas. Os exames de rotina são fundamentais para prevenir doenças e garantir qualidade de vida.', '2025-05-03 09:00:00'),
('post-jejum', 'preciso-estar-em-jejum-para-fazer-exame-de-sangue', 'Preciso estar em jejum para fazer exame de sangue?', 'Essa é uma das dúvidas mais comuns entre pacientes. Afinal, todo exame de sangue exige jejum? A resposta é: nem sempre.', '<p>Essa é uma das dúvidas mais comuns entre pacientes. Afinal, todo exame de sangue exige jejum? A resposta é: nem sempre.</p>\n<h3>O que é o jejum para exames?</h3>\n<p>Jejum significa ficar um período sem ingerir alimentos antes da coleta, geralmente de 8 a 12 horas, dependendo do exame.</p>\n<h3>Quais exames exigem jejum?</h3>\n<ul><li>Glicemia</li><li>Colesterol e triglicerídeos (conforme solicitação médica)</li><li>Alguns exames hormonais</li></ul>\n<h3>Quais não precisam de jejum?</h3>\n<ul><li>Hemograma completo</li><li>Tipagem sanguínea</li><li>Alguns exames de rotina</li></ul>\n<h3>O que acontece se não fizer jejum corretamente?</h3>\n<p>Os resultados podem ser alterados, o que pode levar a interpretações erradas e até necessidade de repetir o exame.</p>\n<h3>Dicas importantes</h3>\n<ul><li>Evite bebidas açucaradas</li><li>Pode beber água normalmente</li><li>Siga sempre a orientação do laboratório</li></ul>\n<p>Antes de fazer seu exame, fale com a equipe da Prontanálises e evite erros. Estamos prontos para te orientar.</p>', '/images/original/B7706g4585af6tsZx8nN-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'Revisão Técnica Prontanálises', 'published', 0, 'Preciso estar em jejum para fazer exame de sangue? | Prontanálises', 'Essa é uma das dúvidas mais comuns entre pacientes. Afinal, todo exame de sangue exige jejum? A resposta é: nem sempre.', '2025-04-27 09:00:00'),
('post-checkup', 'check-up-completo-quais-exames-voce-realmente-precisa-fazer', 'Check-up completo: quais exames você realmente precisa fazer?', 'Fazer um check-up regularmente é uma das melhores formas de prevenir doenças e manter a saúde em dia. Saiba quais exames costumam ser solicitados.', '<p>Fazer um check-up regularmente é uma das melhores formas de prevenir doenças e manter a saúde em dia. Mas você sabe quais exames realmente são necessários?</p>\n<h3>O que é um check-up?</h3>\n<p>É um conjunto de exames que avaliam o estado geral da saúde, ajudando na prevenção e no diagnóstico precoce de doenças.</p>\n<h3>Exames mais comuns em um check-up</h3>\n<ul><li>Hemograma completo</li><li>Glicemia</li><li>Colesterol total e frações</li><li>Triglicerídeos</li><li>Função renal</li><li>Função hepática</li></ul>\n<h3>Existe diferença entre homens e mulheres?</h3>\n<p>Sim. Alguns exames são específicos, como PSA para homens, exames hormonais femininos e avaliações específicas conforme idade.</p>\n<h3>Quem deve fazer check-up?</h3>\n<p>Todos! Principalmente pessoas acima de 30 anos, quem tem histórico familiar de doenças e pessoas com rotina estressante ou sedentária. Não espere sintomas aparecerem. Faça seu check-up na Prontanálises e cuide da sua saúde com quem entende do assunto.</p>', '/images/original/BgfADJFh60d3HEcAZbQv-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'Revisão Técnica Prontanálises', 'published', 0, 'Check-up completo: quais exames você realmente precisa fazer? | Prontanálises', 'Fazer um check-up regularmente é uma das melhores formas de prevenir doenças e manter a saúde em dia. Saiba quais exames costumam ser solicitados.', '2025-04-27 08:30:00'),
('post-processo', 'exames-laboratoriais-entenda-como-funciona-o-processo', 'Exames laboratoriais: entenda como funciona o processo', 'Muitas pessoas têm dúvidas ou até receio sobre como funcionam os exames laboratoriais. Entender o processo pode trazer mais tranquilidade e confiança.', '<p>Muitas pessoas têm dúvidas ou até receio sobre como funcionam os exames laboratoriais. Entender o processo pode trazer mais tranquilidade e confiança.</p>\n<h3>Como é feita a coleta?</h3>\n<p>A coleta é simples e rápida. Pode ser realizada com amostras de sangue, urina ou outros materiais, dependendo do exame.</p>\n<h3>O que acontece depois da coleta?</h3>\n<p>As amostras são encaminhadas para análise em equipamentos modernos, garantindo precisão nos resultados.</p>\n<h3>Quanto tempo demora o resultado?</h3>\n<p>Depende do tipo de exame. Alguns ficam prontos no mesmo dia, enquanto outros podem levar alguns dias.</p>\n<h3>Os exames são seguros?</h3>\n<p>Sim. Laboratórios sérios seguem padrões rigorosos de qualidade, garantindo resultados confiáveis.</p>\n<h3>Por que escolher um laboratório de confiança?</h3>\n<p>Porque a precisão do exame é essencial para um diagnóstico correto. Na Prontanálises, você conta com qualidade, agilidade e confiança em cada resultado.</p>', '/images/original/17GB05B68152IlEwCXAU-1275x795.jpg', 'bcat-exames', 'Equipe Prontanálises', 'Revisão Técnica Prontanálises', 'published', 0, 'Exames laboratoriais: entenda como funciona o processo | Prontanálises', 'Muitas pessoas têm dúvidas ou até receio sobre como funcionam os exames laboratoriais. Entender o processo pode trazer mais tranquilidade e confiança.', '2025-04-27 08:00:00'),
('draft-preparo', 'como-se-preparar-para-exames-laboratoriais', 'Como se preparar para exames laboratoriais', 'Rascunho editorial para revisão técnica sobre boas práticas antes da realização de exames.', '<p>[Rascunho aguardando revisão técnica] Orientações gerais sobre hidratação, jejum, horários de coleta e informe de medicações sem suspensão por conta própria.</p>', NULL, 'bcat-exames', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'Como se preparar para exames laboratoriais | Prontanálises', 'Rascunho editorial para revisão técnica sobre boas práticas antes da realização de exames.', NULL),
('draft-prevencao', 'a-importancia-da-prevencao', 'A importância da prevenção', 'Rascunho editorial para revisão técnica sobre medicina preventiva e acompanhamento periódico.', '<p>[Rascunho aguardando revisão técnica] O acompanhamento regular permite identificar alterações precoces com segurança e orientação médica.</p>', NULL, 'bcat-prevencao', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'A importância da prevenção | Prontanálises', 'Rascunho editorial para revisão técnica sobre medicina preventiva e acompanhamento periódico.', NULL),
('draft-quando-procurar', 'quando-procurar-atendimento-medico', 'Quando procurar atendimento médico', 'Rascunho editorial para revisão técnica sobre sinais de atenção e consultas preventivas.', '<p>[Rascunho aguardando revisão técnica] Orientações informativas sobre o momento adequado para agendar consulta clínica.</p>', NULL, 'bcat-prevencao', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'Quando procurar atendimento médico | Prontanálises', 'Rascunho editorial para revisão técnica sobre sinais de atenção e consultas preventivas.', NULL),
('draft-resultados-internet', 'como-acessar-resultados-pela-internet', 'Como acessar resultados pela internet', 'Rascunho editorial sobre o passo a passo seguro de acesso ao portal de resultados.', '<p>[Rascunho aguardando revisão técnica] Passo a passo para acessar o portal oficial www.laboratorioprontanalises.com.br com seu protocolo e senha individual.</p>', NULL, 'bcat-exames', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'Como acessar resultados pela internet | Prontanálises', 'Rascunho editorial sobre o passo a passo seguro de acesso ao portal de resultados.', NULL),
('draft-cuidados-coleta', 'cuidados-antes-da-coleta-de-sangue', 'Cuidados antes da coleta de sangue', 'Rascunho editorial sobre repouso, hidratação e cuidados após a punção venosa.', '<p>[Rascunho aguardando revisão técnica] Recomendações de conforto e segurança antes e depois da coleta sanguínea.</p>', NULL, 'bcat-exames', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'Cuidados antes da coleta de sangue | Prontanálises', 'Rascunho editorial sobre repouso, hidratação e cuidados após a punção venosa.', NULL),
('draft-saude-preventiva', 'saude-preventiva-e-qualidade-de-vida', 'Saúde preventiva e qualidade de vida', 'Rascunho editorial sobre hábitos saudáveis combinados ao acompanhamento laboratorial e médico.', '<p>[Rascunho aguardando revisão técnica] Conteúdo informativo para revisão do responsável técnico antes da publicação.</p>', NULL, 'bcat-prevencao', 'Equipe Editorial', 'Revisão Técnica Prontanálises', 'draft', 0, 'Saúde preventiva e qualidade de vida | Prontanálises', 'Rascunho editorial sobre hábitos saudáveis combinados ao acompanhamento laboratorial e médico.', NULL);

INSERT IGNORE INTO availability (id, service_type, doctor_id, day_of_week, start_time, end_time, slot_minutes, max_per_slot, is_active) VALUES
('avail-lab-1', 'Exame Laboratorial', NULL, 1, '06:30', '16:30', 30, 4, 1),
('avail-doc-ketury-1', 'Consulta Médica', 'doc-ketury', 1, '08:00', '16:30', 30, 1, 1),
('avail-doc-sara-1', 'Ultrassonografia', 'doc-sara', 1, '08:00', '16:00', 30, 1, 1),
('avail-lab-2', 'Exame Laboratorial', NULL, 2, '06:30', '16:30', 30, 4, 1),
('avail-doc-ketury-2', 'Consulta Médica', 'doc-ketury', 2, '08:00', '16:30', 30, 1, 1),
('avail-doc-sara-2', 'Ultrassonografia', 'doc-sara', 2, '08:00', '16:00', 30, 1, 1),
('avail-lab-3', 'Exame Laboratorial', NULL, 3, '06:30', '16:30', 30, 4, 1),
('avail-doc-ketury-3', 'Consulta Médica', 'doc-ketury', 3, '08:00', '16:30', 30, 1, 1),
('avail-doc-sara-3', 'Ultrassonografia', 'doc-sara', 3, '08:00', '16:00', 30, 1, 1),
('avail-lab-4', 'Exame Laboratorial', NULL, 4, '06:30', '16:30', 30, 4, 1),
('avail-doc-ketury-4', 'Consulta Médica', 'doc-ketury', 4, '08:00', '16:30', 30, 1, 1),
('avail-doc-sara-4', 'Ultrassonografia', 'doc-sara', 4, '08:00', '16:00', 30, 1, 1),
('avail-lab-5', 'Exame Laboratorial', NULL, 5, '06:30', '16:30', 30, 4, 1),
('avail-doc-ketury-5', 'Consulta Médica', 'doc-ketury', 5, '08:00', '16:30', 30, 1, 1),
('avail-doc-sara-5', 'Ultrassonografia', 'doc-sara', 5, '08:00', '16:00', 30, 1, 1),
('avail-lab-6', 'Exame Laboratorial', NULL, 6, '06:30', '11:30', 30, 3, 1),
('avail-doc-ketury-6', 'Consulta Médica', 'doc-ketury', 6, '08:00', '11:30', 30, 1, 1);

INSERT IGNORE INTO integrations (id, slug, name, category, is_enabled, endpoint_url, config_json, documentation) VALUES
('int-portal-externo', 'int-portal-externo', 'Portal Laboratorial Existente', 'Resultados', 1, 'https://www.laboratorioprontanalises.com.br/', '{"mode":"redirect"}', 'Portal oficial em produção utilizado pela clínica para consulta de laudos.'),
('int-lab-api', 'int-lab-api', 'API Oficial do Sistema Laboratorial', 'Resultados', 0, '', '{"authType":"bearer"}', 'Mantida desativada até configuração de credenciais oficiais pelo fornecedor do LIS.'),
('int-whatsapp', 'int-whatsapp', 'WhatsApp Business API', 'Notificações', 0, 'https://wa.me/556936422029', '{"phone":"(69) 99311-0907"}', 'Atendimento direto via link oficial; disparo automático via API aguardando credenciais em produção.'),
('int-smtp', 'int-smtp', 'Serviço de E-mail (SMTP)', 'Notificações', 0, '', '{"port":587}', 'Envio transacional de confirmações genéricas e recuperação de senha mediante variáveis SMTP_*.'),
('int-maps', 'int-maps', 'Google Maps Platform', 'Localização', 0, 'https://www.google.com/maps/dir/?api=1&destination=Av.+Capit%C3%A3o+Silvio,+61+B,+S%C3%A3o+Miguel+do+Guapor%C3%A9,+RO,+76932-000', '{"fallback":"openstreetmap"}', 'Mapa interativo operando via OpenStreetMap até habilitação opcional da chave Google Maps.'),
('int-gsc', 'int-gsc', 'Google Search Console', 'SEO', 0, '', '{}', 'Configure o código de meta tag de verificação no painel administrativo ou variável GOOGLE_SEARCH_CONSOLE_VERIFICATION.'),
('int-gemini', 'int-gemini', 'Gemini AI (Opcional)', 'Inteligência Artificial', 0, '', '{}', 'Integração opcional mantida desativada; o site institucional e administrativo não dependem de IA.');

INSERT IGNORE INTO media (id, filename, url, mime_type, size_bytes, alt_text) VALUES
('med-logo', 'pront-hor-2.png', '/images/original/pront-hor-2.png', 'image/png', 85000, 'Logotipo oficial Prontanálises Medicina Diagnóstica'),
('med-icon', 'ICON-PRONT.png', '/images/original/ICON-PRONT.png', 'image/png', 24000, 'Ícone oficial Prontanálises'),
('med-hero', 'Image-1-1.png', '/images/original/Image-1-1.png', 'image/png', 210000, 'Atendimento clínico Prontanálises'),
('med-lab', 'coronavirus-blood-samples-assortment-lab-1275x795.jpg', '/images/original/coronavirus-blood-samples-assortment-lab-1275x795.jpg', 'image/jpeg', 145000, 'Amostras laboratoriais Prontanálises'),
('med-cons', '63-600x525.jpg', '/images/original/63-600x525.jpg', 'image/jpeg', 78000, 'Consulta médica Prontanálises');

INSERT IGNORE INTO schema_migrations (version) VALUES
('001_initial_schema'),
('002_seed_institutional_data');
