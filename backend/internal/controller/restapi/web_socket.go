package restapi

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/coder/websocket"
	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"golang.org/x/sync/errgroup"
)

type webSocketTimeouts struct {
	pingInterval time.Duration
	ping         time.Duration
	event        time.Duration
}

func (t webSocketTimeouts) withDefaults() webSocketTimeouts {
	if t.pingInterval == 0 {
		t.pingInterval = 30 * time.Second
	}
	if t.ping == 0 {
		t.ping = 15 * time.Second
	}
	if t.event == 0 {
		t.event = 10 * time.Second
	}
	return t
}

func (h *Handler) webSocketHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := GetUserIDFromContext(r.Context())
	if !ok {
		WriteError(w, http.StatusInternalServerError, "id_not_found", "user id not found from context")
		return
	}

	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		Subprotocols:   []string{WebSocketSubprotocol},
		OriginPatterns: h.wsOriginPatterns,
	})
	if err != nil {
		log.Printf("websocket accept err: %v", err)
		return
	}
	defer conn.CloseNow()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	g, ctx := errgroup.WithContext(ctx)

	client := realtime.NewClient(userID, conn)
	h.hub.Register(client)
	defer h.hub.Unregister(client)

	if expiresAt, ok := r.Context().Value(tokenExpiryKey).(time.Time); ok {
		expiry := time.AfterFunc(time.Until(expiresAt), func() {
			client.Close(websocket.StatusPolicyViolation, "token expired")
		})
		defer expiry.Stop()
	}

	g.Go(func() error {
		defer cancel()
		return client.ReadLoop(ctx, func(event realtime.Event) {
			switch event.Type {
			case realtime.EventPing:
				client.Send(realtime.MustJSON(realtime.Event{Type: realtime.EventPong}))
			case realtime.EventSendMessage:
				h.handleWebSocketSendMessage(ctx, client, userID, event)
			default:
				client.Send(realtime.NewErrorEvent("unsupported_event", "unsupported event type"))
			}
		})
	})
	g.Go(func() error {
		return client.WriteLoop(ctx)
	})
	g.Go(func() error {
		return client.PingLoop(ctx, h.wsTimeouts.pingInterval, h.wsTimeouts.ping)
	})

	if err := g.Wait(); err != nil && !isExpectedWebSocketClose(err) {
		log.Printf("websocket connection ended with error: %v", err)
	}
}

func webSocketOriginPatterns(origins []string) []string {
	if len(origins) == 0 {
		return nil
	}
	escape := strings.NewReplacer(`\`, `\\`, `*`, `\*`, `?`, `\?`, `[`, `\[`, `]`, `\]`)
	patterns := make([]string, 0, len(origins))
	for _, origin := range origins {
		patterns = append(patterns, escape.Replace(origin))
	}
	return patterns
}

type messageAck struct {
	*model.Message
	ClientMessageID string `json:"client_message_id,omitempty"`
}

func (h *Handler) handleWebSocketSendMessage(ctx context.Context, client *realtime.Client, userID string, event realtime.Event) {
	var payload realtime.SendMessagePayload
	if err := json.Unmarshal(event.Data, &payload); err != nil {
		client.Send(realtime.NewErrorEvent("invalid_payload", "invalid websocket event payload"))
		return
	}
	clientMessageID := ""
	if payload.ClientMessageID != nil {
		clientMessageID = *payload.ClientMessageID
	}

	ctx, cancel := context.WithTimeout(ctx, h.wsTimeouts.event)
	defer cancel()
	msg, err := h.message.Send(ctx, userID, payload.ChatID, model.CreateMessageRequest{
		Content:          payload.Content,
		ReplyToMessageID: payload.ReplyToMessageID,
		ClientMessageID:  payload.ClientMessageID,
	})
	if err != nil {
		status, code, message := publicError(err)
		if status == http.StatusInternalServerError {
			log.Printf("websocket send failed: %v", err)
		}
		client.Send(realtime.NewSendErrorEvent(clientMessageID, code, message))
		return
	}

	client.Send(realtime.MustEventJSON(realtime.EventMessageAck, messageAck{Message: msg, ClientMessageID: clientMessageID}))
	if err := h.notifier.NotifyMessageCreated(ctx, userID, msg); err != nil {
		log.Printf("websocket message created broadcast failed: %v", err)
	}
}

func isExpectedWebSocketClose(err error) bool {
	if errors.Is(err, context.Canceled) {
		return true
	}
	switch websocket.CloseStatus(err) {
	case websocket.StatusNormalClosure, websocket.StatusGoingAway, websocket.StatusPolicyViolation:
		return true
	default:
		return false
	}
}
