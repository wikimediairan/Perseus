CREATE TABLE IF NOT EXISTS service_budget (
  budget_day DATE NOT NULL PRIMARY KEY,
  committed_micros BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS model_calls (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  job_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  chunk_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  model VARCHAR(255) NOT NULL,
  kind ENUM('chunk','segment','repair') NOT NULL,
  budget_day DATE NOT NULL,
  reserved_tokens INT UNSIGNED NOT NULL,
  output_limit INT UNSIGNED NOT NULL,
  reserved_micros BIGINT UNSIGNED NOT NULL,
  status ENUM('reserved','accepted','invalid','rejected','unknown') NOT NULL,
  generation_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  prompt_tokens INT UNSIGNED NULL,
  completion_tokens INT UNSIGNED NULL,
  total_tokens INT UNSIGNED NULL,
  cost_usd DECIMAL(20,12) NULL,
  charged_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  exposure_tokens INT UNSIGNED NOT NULL,
  committed_micros BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  settled_at DATETIME(3) NULL,
  KEY idx_calls_user_day (user_id,budget_day),
  KEY idx_calls_job (job_id),
  KEY idx_calls_pending (status,created_at),
  KEY idx_calls_day (budget_day),
  CONSTRAINT fk_calls_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
