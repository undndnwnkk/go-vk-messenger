package restapi

import (
	"context"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"github.com/undndnwnkk/go-vk-messenger/internal/service"
)

const broadcastTimeout = 5 * time.Second

type MessageNotifier struct {
	chat service.ChatService
	hub  *realtime.Hub
}

func NewMessageNotifier(chat service.ChatService, hub *realtime.Hub) *MessageNotifier {
	return &MessageNotifier{chat: chat, hub: hub}
}

func (n *MessageNotifier) NotifyMessageCreated(ctx context.Context, msg *model.Message) error {
	return n.NotifyMessageUpdated(ctx, realtime.EventMessageCreated, msg)
}

func (n *MessageNotifier) NotifyMessageUpdated(ctx context.Context, eventType realtime.EventType, msg *model.Message) error {
	return n.notifyChat(ctx, msg.ChatID, "", eventType, msg)
}

func (n *MessageNotifier) NotifyReactionsUpdated(ctx context.Context, state *model.MessageReactions) error {
	return n.notifyChat(ctx, state.ChatID, "", realtime.EventReactionsUpdated, state)
}

func (n *MessageNotifier) NotifyReadUpdated(ctx context.Context, state *model.ChatReadState) error {
	return n.notifyChat(ctx, state.ChatID, state.UserID, realtime.EventReadUpdated, state)
}

func (n *MessageNotifier) notifyChat(ctx context.Context, chatID, exceptUserID string, eventType realtime.EventType, data any) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), broadcastTimeout)
	defer cancel()
	members, err := n.chat.ListRecipients(ctx, chatID)
	if err != nil {
		return err
	}

	userIDs := make([]string, 0, len(members))
	for _, member := range members {
		if member.UserID != exceptUserID {
			userIDs = append(userIDs, member.UserID)
		}
	}
	n.hub.SendToUsers(userIDs, realtime.MustEventJSON(eventType, data))
	return nil
}
