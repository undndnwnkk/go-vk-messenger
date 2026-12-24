package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

const clientMessageIDIndex = "messages_sender_client_message_id_key"

var ErrDuplicateClientMessageID = errors.New("client message id already used")

type MessageRepository struct {
	db *pgxpool.Pool
}

func NewMessageRepository(db *pgxpool.Pool) *MessageRepository {
	return &MessageRepository{db: db}
}
func (r *MessageRepository) Create(
	ctx context.Context,
	chatID string,
	senderID string,
	content string,
	replyToMessageID *int64,
	clientMessageID *string,
) (*model.Message, error) {
	res, err := scanMessage(r.db.QueryRow(
		ctx,
		createMessageQuery,
		chatID, senderID, content, replyToMessageID, clientMessageID,
	))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == clientMessageIDIndex {
			return nil, ErrDuplicateClientMessageID
		}
		return nil, fmt.Errorf("error creating message: %w", writeRejection(ctx, r.db, chatID, senderID, err))
	}

	return res, nil
}

func (r *MessageRepository) GetByClientMessageID(ctx context.Context, senderID, clientMessageID string) (*model.Message, error) {
	msg, err := scanMessage(r.db.QueryRow(ctx, `SELECT `+messageColumns+` FROM messages WHERE sender_id = $1 AND client_message_id = $2`, senderID, clientMessageID))
	if err != nil {
		return nil, fmt.Errorf("get message by client id: %w", err)
	}
	return msg, nil
}

func scanMessage(row pgx.Row) (*model.Message, error) {
	var msg model.Message
	err := row.Scan(&msg.ID, &msg.ChatID, &msg.SenderID, &msg.Content, &msg.CreatedAt, &msg.EditedAt, &msg.DeletedAt, &msg.ReplyToMessageID, &msg.ReplyTo, &msg.ReactionsVersion, &msg.Reactions)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrMessageNotFound
		}
		return nil, err
	}
	msg.Edited = msg.EditedAt != nil
	msg.Deleted = msg.DeletedAt != nil
	return &msg, nil
}

type rowQuerier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func writeRejection(ctx context.Context, db rowQuerier, chatID, userID string, err error) error {
	if !errors.Is(err, ErrMessageNotFound) {
		return err
	}
	var member bool
	if checkErr := db.QueryRow(ctx, isMemberQuery, chatID, userID).Scan(&member); checkErr != nil {
		return fmt.Errorf("check membership: %w", checkErr)
	}
	if !member {
		return ErrMemberNotFound
	}
	return err
}

func (r *MessageRepository) GetByID(ctx context.Context, chatID string, messageID int64) (*model.Message, error) {
	msg, err := scanMessage(r.db.QueryRow(ctx, `SELECT `+messageColumns+` FROM messages WHERE chat_id = $1 AND id = $2`, chatID, messageID))
	if err != nil {
		return nil, fmt.Errorf("get message: %w", err)
	}
	return msg, nil
}

func (r *MessageRepository) Edit(ctx context.Context, chatID, senderID string, messageID int64, content string) (*model.Message, error) {
	msg, err := scanMessage(r.db.QueryRow(ctx, `
		UPDATE messages SET content = $4, edited_at = clock_timestamp()
		WHERE chat_id = $1 AND sender_id = $2 AND id = $3 AND deleted_at IS NULL AND `+senderIsMember+`
		RETURNING `+messageColumns, chatID, senderID, messageID, content))
	if err != nil {
		return nil, fmt.Errorf("edit message: %w", writeRejection(ctx, r.db, chatID, senderID, err))
	}
	return msg, nil
}

func (r *MessageRepository) Delete(ctx context.Context, chatID, senderID string, messageID int64) (*model.Message, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin delete message: %w", err)
	}
	defer tx.Rollback(ctx)
	msg, err := scanMessage(tx.QueryRow(ctx, `
		UPDATE messages SET content = '', deleted_at = clock_timestamp(), reactions_version = reactions_version + 1
		WHERE chat_id = $1 AND sender_id = $2 AND id = $3 AND deleted_at IS NULL AND `+senderIsMember+`
		RETURNING `+messageColumns, chatID, senderID, messageID))
	if err != nil {
		return nil, fmt.Errorf("delete message: %w", writeRejection(ctx, tx, chatID, senderID, err))
	}
	if _, err := tx.Exec(ctx, "DELETE FROM message_reactions WHERE message_id = $1", messageID); err != nil {
		return nil, fmt.Errorf("delete message reactions: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit delete message: %w", err)
	}
	return msg, nil
}

func (r *MessageRepository) ListBefore(
	ctx context.Context,
	chatID string,
	beforeID *int64,
	limit int,
) ([]model.Message, error) {
	messages := make([]model.Message, 0)

	rows, err := r.db.Query(ctx,
		beforeIDQuery,
		chatID,
		beforeID,
		limit,
	)

	if err != nil {
		return nil, fmt.Errorf("error list before: %w", err)
	}

	defer rows.Close()

	for rows.Next() {
		m, err := scanMessage(rows)
		if err != nil {
			return nil, fmt.Errorf("error rows next: %w", err)
		}
		messages = append(messages, *m)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate messages: %w", err)
	}
	return messages, nil
}

func (r *MessageRepository) Search(
	ctx context.Context,
	chatID string,
	query string,
	limit int,
) ([]model.Message, error) {
	messages := make([]model.Message, 0)

	rows, err := r.db.Query(ctx, searchMessagesQuery, chatID, "%"+escapeLike(query)+"%", limit)
	if err != nil {
		return nil, fmt.Errorf("error searching messages: %w", err)
	}

	defer rows.Close()

	for rows.Next() {
		m, err := scanMessage(rows)
		if err != nil {
			return nil, fmt.Errorf("error reading messages: %w", err)
		}

		messages = append(messages, *m)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate messages: %w", err)
	}
	return messages, nil
}

const messageColumns = `id, chat_id, sender_id, content, created_at, edited_at, deleted_at, reply_to_message_id,
	(SELECT jsonb_build_object(
		'id', parent.id, 'sender_id', parent.sender_id, 'content', parent.content,
		'edited', parent.edited_at IS NOT NULL, 'edited_at', parent.edited_at,
		'deleted', parent.deleted_at IS NOT NULL, 'deleted_at', parent.deleted_at
	) FROM messages parent
	WHERE parent.chat_id = messages.chat_id AND parent.id = messages.reply_to_message_id) AS reply_to,
	reactions_version, ` + messageReactionsJSON

const senderIsMember = `EXISTS (SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2 FOR KEY SHARE)`

var (
	isMemberQuery      = "SELECT EXISTS (SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2)"
	lockMemberQuery    = "SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2 FOR KEY SHARE"
	createMessageQuery = `
		INSERT INTO messages (chat_id, sender_id, content, reply_to_message_id, client_message_id)
		SELECT member.chat_id, member.user_id, $3, $4::bigint, $5
		FROM chat_members member
		WHERE member.chat_id = $1 AND member.user_id = $2
			AND ($4::bigint IS NULL OR EXISTS (
				SELECT 1 FROM messages
				WHERE chat_id = $1 AND id = $4 AND deleted_at IS NULL
			))
		FOR KEY SHARE OF member
		RETURNING ` + messageColumns
	beforeIDQuery = `
		SELECT ` + messageColumns + `
		FROM messages
		WHERE chat_id = $1 AND ($2::bigint IS NULL OR id < $2)
		ORDER BY id DESC
		LIMIT $3
	`
	searchMessagesQuery = `
		SELECT ` + messageColumns + `
		FROM messages
		WHERE chat_id = $1 AND deleted_at IS NULL
  			AND content ILIKE $2
		ORDER BY id DESC
		LIMIT $3;
	`
)
