-- Additive only: approved backup, staging and verified writer. Never boot or Preview DDL.
CREATE TABLE IF NOT EXISTS sbc_connect_messages_v1 (
 tenant_id BIGINT NOT NULL,id CHAR(36) NOT NULL,sender_id VARCHAR(80) NOT NULL,
 recipient_id VARCHAR(80) NOT NULL,message TEXT NOT NULL,priority VARCHAR(12) NOT NULL,
 created_at DATETIME(3) NOT NULL,read_at DATETIME(3) NULL,
 PRIMARY KEY(tenant_id,sender_id,id),
 KEY idx_connect_recipient(tenant_id,recipient_id,created_at),
 KEY idx_connect_unread(tenant_id,recipient_id,read_at,priority,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
