-- Alinha bancos criados pela migração 001 e pelos scripts do Compose.
-- Não altera salts, chaves ou ciphertext: dados incompatíveis abortam a transação.
DO $$
DECLARE
    rule RECORD;
BEGIN
    FOR rule IN SELECT * FROM (VALUES
        ('users', 'uq_users_kdf_salt', 'UNIQUE (kdf_salt)'),
        ('users', 'ck_users_wrapped_vault_key_length', 'CHECK (octet_length(wrapped_vault_key) BETWEEN 48 AND 128)'),
        ('users', 'ck_users_failed_attempts', 'CHECK (failed_attempts >= 0)'),
        ('sessions', 'ck_sessions_token_hash_length', 'CHECK (octet_length(token_hash) = 32)'),
        ('sessions', 'ck_sessions_expires_at', 'CHECK (expires_at > created_at)'),
        ('vault_items', 'uq_vault_items_user_id_iv', 'UNIQUE (user_id, iv) DEFERRABLE INITIALLY IMMEDIATE'),
        ('vault_items', 'ck_vault_items_version', 'CHECK (version >= 1)')
    ) AS rules(table_name, constraint_name, definition)
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = to_regclass(rule.table_name) AND conname = rule.constraint_name
        ) THEN
            EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', rule.table_name, rule.constraint_name, rule.definition);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'sessions'::regclass AND conname = 'sessions_user_id_fkey') THEN
        ALTER TABLE sessions DROP CONSTRAINT sessions_user_id_fkey;
        ALTER TABLE sessions ADD CONSTRAINT fk_sessions_user_id
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE RESTRICT;
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_vault_items_user_id_updated_at ON vault_items (user_id, updated_at DESC);
DROP INDEX IF EXISTS sessions_user_id_idx;
DROP INDEX IF EXISTS vault_items_user_id_idx;
