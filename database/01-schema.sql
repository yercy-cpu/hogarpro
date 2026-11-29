-- HogarPro · Esquema SQL unificado (22 tablas, collation utf8mb4_unicode_ci).
-- Selecciona una base vacía antes de importar este archivo manualmente, o ejecuta `npm run db:init`.

CREATE TABLE IF NOT EXISTS categories (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(80) NOT NULL,
 slug VARCHAR(80) NOT NULL UNIQUE,
 description VARCHAR(150) NOT NULL,
 enabled BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE,
 phone VARCHAR(20) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL,
 role ENUM('client','professional','admin') NOT NULL,
 district VARCHAR(100) NOT NULL DEFAULT 'Tamburco, Abancay',
 email_verified BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_users_role_verified_district (role, email_verified, district)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_profile_extras (
 user_id INT UNSIGNED PRIMARY KEY,
 service_address VARCHAR(200) NULL,
 photo_mime VARCHAR(32) NULL,
 photo_data MEDIUMBLOB NULL,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS professional_profiles (
 user_id INT UNSIGNED PRIMARY KEY,
 bio TEXT NOT NULL,
 experience_years INT UNSIGNED NOT NULL DEFAULT 0,
 available BOOLEAN NOT NULL DEFAULT TRUE,
 rating DECIMAL(2,1) NOT NULL DEFAULT 0.0,
 review_count INT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX idx_pro_available_exp (available, experience_years)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS professional_categories (
 professional_id INT UNSIGNED NOT NULL,
 category_id INT UNSIGNED NOT NULL,
 PRIMARY KEY (professional_id, category_id),
 FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
 FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS professional_schedule (
 professional_id INT UNSIGNED NOT NULL,
 weekday TINYINT UNSIGNED NOT NULL,
 start_time TIME NOT NULL,
 end_time TIME NOT NULL,
 PRIMARY KEY (professional_id, weekday, start_time),
 FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS schedule_blocks (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 professional_id INT UNSIGNED NOT NULL,
 day DATE NOT NULL,
 start_time TIME NOT NULL,
 end_time TIME NOT NULL,
 FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
 INDEX idx_schedule_blocks_pro_day (professional_id, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS professional_credentials (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 professional_id INT UNSIGNED NOT NULL,
 kind ENUM('identity','experience','certificate') NOT NULL,
 mime_type VARCHAR(30) NOT NULL,
 file_data MEDIUMBLOB NOT NULL,
 status ENUM('pending','approved','rejected','correction') NOT NULL DEFAULT 'pending',
 note VARCHAR(1000) NOT NULL DEFAULT '',
 reviewer_id INT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at DATETIME NULL,
 FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id),
 FOREIGN KEY (reviewer_id) REFERENCES users(id),
 INDEX idx_credentials_pro_kind (professional_id, kind, id),
 INDEX idx_credentials_status (status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
 token_hash CHAR(64) PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX idx_session_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_verifications (
 user_id INT UNSIGNED PRIMARY KEY,
 nonce CHAR(32) NOT NULL,
 code_mac CHAR(64) NULL,
 expires_at DATETIME NOT NULL,
 sent_at DATETIME NOT NULL,
 window_start DATETIME NOT NULL,
 sends TINYINT UNSIGNED NOT NULL,
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
 user_id INT UNSIGNED PRIMARY KEY,
 nonce CHAR(32) NOT NULL,
 code_mac CHAR(64) NULL,
 expires_at DATETIME NOT NULL,
 sent_at DATETIME NOT NULL,
 window_start DATETIME NOT NULL,
 sends TINYINT UNSIGNED NOT NULL DEFAULT 1,
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX idx_password_resets_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requests (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 client_id INT UNSIGNED NOT NULL,
 professional_id INT UNSIGNED NOT NULL,
 category_id INT UNSIGNED NOT NULL,
 description TEXT NOT NULL,
 address VARCHAR(200) NOT NULL,
 district VARCHAR(100) NOT NULL,
 reference VARCHAR(250) NOT NULL DEFAULT '',
 preferred_when ENUM('soon','scheduled') NOT NULL DEFAULT 'soon',
 preferred_date DATE NULL,
 preferred_time TIME NULL,
 status ENUM('pending','accepted','rejected','cancelled','completed','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation') NOT NULL DEFAULT 'pending',
 booking_start DATETIME NULL,
 booking_end DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (client_id) REFERENCES users(id),
 FOREIGN KEY (professional_id) REFERENCES professional_profiles(user_id),
 FOREIGN KEY (category_id) REFERENCES categories(id),
 INDEX idx_client_requests (client_id, created_at, id),
 INDEX idx_professional_requests (professional_id, status, created_at, id),
 INDEX idx_requests_client_status (client_id, status, created_at, id),
 INDEX idx_requests_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_events (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 actor_id INT UNSIGNED NOT NULL,
 status ENUM('pending','accepted','rejected','cancelled','completed','quoted','contracted','en_route','arrived','in_progress','awaiting_confirmation') NOT NULL,
 note VARCHAR(300) NOT NULL DEFAULT '',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
 FOREIGN KEY (actor_id) REFERENCES users(id),
 INDEX idx_request_events_req (request_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_attachments (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 filename VARCHAR(100) NOT NULL,
 mime_type VARCHAR(40) NOT NULL,
 data MEDIUMBLOB NOT NULL,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
 INDEX idx_attachments_request (request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_submissions (
 client_id INT UNSIGNED NOT NULL,
 submission_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_id INT UNSIGNED DEFAULT NULL,
 PRIMARY KEY (client_id, submission_key),
 FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_tracking (
 request_id INT UNSIGNED NOT NULL PRIMARY KEY,
 destination_lat DOUBLE NOT NULL,
 destination_lng DOUBLE NOT NULL,
 live_lat DOUBLE NULL,
 live_lng DOUBLE NULL,
 live_accuracy DOUBLE NULL,
 live_updated_at DATETIME(3) NULL,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quotes (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 amount DECIMAL(10,2) NOT NULL,
 scope TEXT NOT NULL,
 conditions VARCHAR(1000) NOT NULL,
 starts_at DATETIME NOT NULL,
 ends_at DATETIME NOT NULL,
 status ENUM('pending','accepted','rejected','superseded') NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
 INDEX idx_quotes_request (request_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reviews (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL UNIQUE,
 rating TINYINT UNSIGNED NOT NULL,
 comment VARCHAR(1000) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_incidents (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 reporter_id INT UNSIGNED NOT NULL,
 kind ENUM('service','conduct','payment','other') NOT NULL,
 description VARCHAR(1500) NOT NULL,
 status ENUM('open','reviewing','resolved') NOT NULL DEFAULT 'open',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (request_id) REFERENCES requests(id),
 FOREIGN KEY (reporter_id) REFERENCES users(id),
 INDEX idx_incidents_req_rep (request_id, reporter_id, id),
 INDEX idx_incidents_status (status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_incident_events (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 incident_id INT UNSIGNED NOT NULL,
 actor_id INT UNSIGNED NOT NULL,
 status ENUM('open','reviewing','resolved') NOT NULL,
 note VARCHAR(1000) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (incident_id) REFERENCES service_incidents(id),
 FOREIGN KEY (actor_id) REFERENCES users(id),
 INDEX idx_incident_events_inc (incident_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id INT UNSIGNED NOT NULL,
 request_id INT UNSIGNED NULL,
 kind ENUM('request','quote','status','review','message','credential','incident','system') NOT NULL DEFAULT 'system',
 title VARCHAR(140) NOT NULL,
 body VARCHAR(400) NOT NULL,
 link VARCHAR(255) NOT NULL DEFAULT '',
 is_read BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
 INDEX idx_notifications_user_read (user_id, is_read, id),
 INDEX idx_notifications_user_created (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_messages (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id INT UNSIGNED NOT NULL,
 sender_id INT UNSIGNED NOT NULL,
 body VARCHAR(1000) NOT NULL,
 read_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
 FOREIGN KEY (sender_id) REFERENCES users(id),
 INDEX idx_messages_request (request_id, id),
 INDEX idx_messages_unread (request_id, sender_id, read_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
