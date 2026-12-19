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
