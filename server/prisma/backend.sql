CREATE TABLE `oauth_identities` (
  tenant_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  provider VARCHAR(24) NOT NULL,
  provider_subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (tenant_id, provider, provider_subject),
  UNIQUE KEY uq_oauth_user (tenant_id, user_id, provider),
  CONSTRAINT fk_oauth_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id)
);

CREATE TABLE `refresh_sessions` (
  id CHAR(36) PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  family_id CHAR(36) NOT NULL,
  user_agent VARCHAR(512),
  ip_address VARCHAR(64),
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3),
  replaced_by_token_id CHAR(36),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY ix_refresh_user (tenant_id, user_id, revoked_at, expires_at),
  KEY ix_refresh_family (family_id, revoked_at),
  CONSTRAINT fk_refresh_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id)
);

CREATE TABLE `command_receipts` (
  tenant_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  command_name VARCHAR(64) NOT NULL,
  request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_json JSON,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (tenant_id, user_id, command_name, request_key),
  CONSTRAINT fk_receipt_user FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id)
);

CREATE TABLE `document_files` (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  learner_document_id BIGINT,
  vehicle_document_id BIGINT,
  content MEDIUMBLOB NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  media_type VARCHAR(100) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_file_learner_document (tenant_id, learner_document_id),
  UNIQUE KEY uq_file_vehicle_document (tenant_id, vehicle_document_id),
  CONSTRAINT fk_file_learner FOREIGN KEY (tenant_id, learner_document_id) REFERENCES learner_documents(tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_file_vehicle FOREIGN KEY (tenant_id, vehicle_document_id) REFERENCES vehicle_documents(tenant_id, id) ON DELETE CASCADE
);
