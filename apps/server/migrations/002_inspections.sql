-- HSE inspections: sites, versioned checklists, inspections, answers, non-conformances and CAPA.

CREATE TABLE IF NOT EXISTS regions (
  code VARCHAR(32) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sites (
  code VARCHAR(32) NOT NULL PRIMARY KEY,
  region_code VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  -- Placeholder; real site locations are not stored in this repository.
  location_ref VARCHAR(40) NOT NULL DEFAULT 'SITE_ADDRESS',
  owner_code VARCHAR(64) NOT NULL,
  CONSTRAINT fk_site_region FOREIGN KEY (region_code) REFERENCES regions (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS checklist_templates (
  code VARCHAR(32) NOT NULL,
  version INT UNSIGNED NOT NULL,
  title VARCHAR(120) NOT NULL,
  items JSON NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  published_by VARCHAR(64) NOT NULL,
  PRIMARY KEY (code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id CHAR(36) NOT NULL PRIMARY KEY,
  region_code VARCHAR(32) NOT NULL,
  site_code VARCHAR(32) NOT NULL,
  template_code VARCHAR(32) NOT NULL,
  template_version INT UNSIGNED NOT NULL,
  inspected_on DATE NOT NULL,
  inspector VARCHAR(64) NOT NULL,
  answers JSON NOT NULL,
  score_bps INT NOT NULL,
  grade ENUM('GREEN','AMBER','RED','FAIL') NOT NULL,
  KEY idx_insp_site (site_code, inspected_on),
  CONSTRAINT fk_insp_site FOREIGN KEY (site_code) REFERENCES sites (code),
  CONSTRAINT fk_insp_template FOREIGN KEY (template_code, template_version) REFERENCES checklist_templates (code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS non_conformances (
  id CHAR(36) NOT NULL PRIMARY KEY,
  region_code VARCHAR(32) NOT NULL,
  inspection_id CHAR(36) NOT NULL,
  site_code VARCHAR(32) NOT NULL,
  item_code VARCHAR(16) NOT NULL,
  finding VARCHAR(500) NOT NULL,
  severity ENUM('HIGH','MEDIUM') NOT NULL,
  owner_code VARCHAR(64) NOT NULL,
  due_date DATE NOT NULL,
  status ENUM('OPEN','ACTION_SUBMITTED','VERIFIED') NOT NULL DEFAULT 'OPEN',
  action_taken VARCHAR(500) NULL,
  action_evidence VARCHAR(48) NULL,
  submitted_by VARCHAR(64) NULL,
  verified_by VARCHAR(64) NULL,
  reopen_count INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_nc_item (inspection_id, item_code),
  KEY idx_nc_site (site_code, status),
  CONSTRAINT fk_nc_inspection FOREIGN KEY (inspection_id) REFERENCES inspections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
