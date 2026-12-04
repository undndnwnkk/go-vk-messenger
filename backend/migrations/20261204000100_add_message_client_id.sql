-- +goose Up
ALTER TABLE messages ADD COLUMN client_message_id TEXT;
CREATE UNIQUE INDEX messages_sender_client_message_id_key
    ON messages (sender_id, client_message_id)
    WHERE client_message_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS messages_sender_client_message_id_key;
ALTER TABLE messages DROP COLUMN client_message_id;
