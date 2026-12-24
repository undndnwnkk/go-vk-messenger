package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/repository"
)

type MessageRepositoryInterface interface {
	SetReaction(ctx context.Context, chatID, userID string, messageID int64, reaction string, add bool) (*model.MessageReactions, bool, error)
	GetByID(ctx context.Context, chatID string, messageID int64) (*model.Message, error)
	Edit(ctx context.Context, chatID, senderID string, messageID int64, content string) (*model.Message, error)
	Delete(ctx context.Context, chatID, senderID string, messageID int64) (*model.Message, error)

	Create(
		ctx context.Context,
		chatID string,
		senderID string,
		content string,
		replyToMessageID *int64,
		clientMessageID *string,
	) (*model.Message, error)
	GetByClientMessageID(ctx context.Context, senderID, clientMessageID string) (*model.Message, error)

	ListBefore(
		ctx context.Context,
		chatID string,
		beforeID *int64,
		limit int,
	) ([]model.Message, error)

	Search(
		ctx context.Context,
		chatID string,
		query string,
		limit int,
	) ([]model.Message, error)
}

type MessageService struct {
	msgRepo     MessageRepositoryInterface
	chatService ChatService
	limiter     MessageLimiter
}

func NewMessageService(
	msgRepo MessageRepositoryInterface,
	chatService ChatService,
) *MessageService {
	return NewMessageServiceWithLimiter(msgRepo, chatService, NewMessageRateLimiter())
}

func NewMessageServiceWithLimiter(
	msgRepo MessageRepositoryInterface,
	chatService ChatService,
	limiter MessageLimiter,
) *MessageService {
	return &MessageService{msgRepo: msgRepo, chatService: chatService, limiter: limiter}
}

func (s *MessageService) Send(ctx context.Context, senderID, chatID string, req model.CreateMessageRequest) (*model.Message, error) {
	if err := validateMessageContent(req.Content); err != nil {
		return nil, err
	}
	if req.ReplyToMessageID != nil && *req.ReplyToMessageID <= 0 {
		return nil, ErrInvalidMessageID
	}
	if err := normalizeChatIDs(&senderID, &chatID); err != nil {
		return nil, err
	}
	if req.ClientMessageID != nil {
		if !validClientMessageID(*req.ClientMessageID) {
			return nil, ErrInvalidClientMessageID
		}
		if existing, err := s.sentWithClientID(ctx, senderID, chatID, *req.ClientMessageID); existing != nil || err != nil {
			return existing, err
		}
	}

	allowed, err := s.limiter.Check(ctx, senderID)
	if err != nil {
		return nil, ErrRateLimiterUnavailable
	}
	if !allowed {
		return nil, ErrRateLimited
	}

	if _, err := s.chatService.GetChatByID(ctx, senderID, chatID); err != nil {
		return nil, fmt.Errorf("check message chat access: %w", err)
	}

	msg, err := s.msgRepo.Create(ctx, chatID, senderID, req.Content, req.ReplyToMessageID, req.ClientMessageID)
	if errors.Is(err, repository.ErrDuplicateClientMessageID) && req.ClientMessageID != nil {
		existing, lookupErr := s.sentWithClientID(ctx, senderID, chatID, *req.ClientMessageID)
		if existing != nil || lookupErr != nil {
			return existing, lookupErr
		}
	}
	if err != nil {
		return nil, messageRepoError(err)
	}

	return msg, nil
}

func (s *MessageService) sentWithClientID(ctx context.Context, senderID, chatID, clientMessageID string) (*model.Message, error) {
	existing, err := s.msgRepo.GetByClientMessageID(ctx, senderID, clientMessageID)
	if errors.Is(err, repository.ErrMessageNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if existing.ChatID != chatID {
		return nil, ErrClientMessageIDConflict
	}
	if _, err := s.chatService.GetChatByID(ctx, senderID, chatID); err != nil {
		return nil, fmt.Errorf("check message chat access: %w", err)
	}
	return existing, nil
}

func validClientMessageID(id string) bool {
	if len(id) == 0 || len(id) > 64 {
		return false
	}
	for _, r := range id {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

func (s *MessageService) History(ctx context.Context, userID, chatID string, beforeID *int64, limit int) (*model.MessagePage, error) {
	if limit <= 0 {
		return nil, ErrInvalidLimit
	}
	if limit > 100 {
		limit = 100
	}

	if beforeID != nil && *beforeID <= 0 {
		return nil, ErrInvalidCursor
	}

	if _, err := s.chatService.GetChatByID(ctx, userID, chatID); err != nil {
		return nil, fmt.Errorf("check message chat access: %w", err)
	}

	messages, err := s.msgRepo.ListBefore(ctx, chatID, beforeID, limit+1)
	if err != nil {
		return nil, err
	}

	page := &model.MessagePage{Messages: messages}
	if len(messages) > limit {
		page.Messages = messages[:limit]
		cursor := page.Messages[limit-1].ID
		page.NextCursor = &cursor
	}
	return page, nil
}

func (s *MessageService) Search(ctx context.Context, userID, chatID, query string) ([]model.Message, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return nil, ErrEmptySearchQuery
	}
	if !storableText(query) {
		return nil, ErrInvalidText
	}

	if _, err := s.chatService.GetChatByID(ctx, userID, chatID); err != nil {
		return nil, fmt.Errorf("check message chat access: %w", err)
	}

	messages, err := s.msgRepo.Search(ctx, chatID, query, 50)
	if err != nil {
		return nil, err
	}

	return messages, nil
}

func validateMessageContent(content string) error {
	if len(strings.TrimSpace(content)) == 0 {
		return ErrEmptyMessage
	}
	if utf8.RuneCountInString(content) > 4000 {
		return ErrMessageTooLong
	}
	if !storableText(content) {
		return ErrInvalidText
	}
	return nil
}

func (s *MessageService) Edit(ctx context.Context, userID, chatID string, messageID int64, req model.EditMessageRequest) (*model.Message, error) {
	if err := validateMessageContent(req.Content); err != nil {
		return nil, err
	}
	if err := normalizeChatIDs(&userID, &chatID); err != nil {
		return nil, err
	}
	if err := s.requireMessageAuthor(ctx, userID, chatID, messageID); err != nil {
		return nil, err
	}
	msg, err := s.msgRepo.Edit(ctx, chatID, userID, messageID, req.Content)
	return msg, messageRepoError(err)
}

func (s *MessageService) Delete(ctx context.Context, userID, chatID string, messageID int64) (*model.Message, error) {
	if err := normalizeChatIDs(&userID, &chatID); err != nil {
		return nil, err
	}
	if err := s.requireMessageAuthor(ctx, userID, chatID, messageID); err != nil {
		return nil, err
	}
	msg, err := s.msgRepo.Delete(ctx, chatID, userID, messageID)
	return msg, messageRepoError(err)
}

func (s *MessageService) requireMessageAuthor(ctx context.Context, userID, chatID string, messageID int64) error {
	if messageID <= 0 {
		return ErrInvalidMessageID
	}
	if _, err := s.chatService.GetChatByID(ctx, userID, chatID); err != nil {
		return fmt.Errorf("check message chat access: %w", err)
	}
	msg, err := s.msgRepo.GetByID(ctx, chatID, messageID)
	if err != nil {
		return messageRepoError(err)
	}
	if msg.Deleted {
		return ErrMessageNotFound
	}
	if msg.SenderID != userID {
		return ErrNotMessageAuthor
	}
	return nil
}

func messageRepoError(err error) error {
	if errors.Is(err, repository.ErrMessageNotFound) {
		return ErrMessageNotFound
	}
	if errors.Is(err, repository.ErrMemberNotFound) {
		return ErrChatNotFound
	}
	return err
}

var (
	ErrNotMessageAuthor        = errors.New("only the message author can edit or delete it")
	ErrEmptyMessage            = errors.New("message cannot be empty")
	ErrInvalidText             = errors.New("text contains characters that cannot be stored")
	ErrMessageTooLong          = errors.New("message is too long")
	ErrInvalidLimit            = errors.New("invalid limit")
	ErrInvalidCursor           = errors.New("invalid cursor")
	ErrEmptySearchQuery        = errors.New("search query cannot be empty")
	ErrRateLimited             = errors.New("too many messages")
	ErrRateLimiterUnavailable  = errors.New("message rate limiter unavailable")
	ErrInvalidClientMessageID  = errors.New("client_message_id must be 1 to 64 letters, digits, '-' or '_'")
	ErrClientMessageIDConflict = errors.New("client_message_id was already used in another chat")
)
