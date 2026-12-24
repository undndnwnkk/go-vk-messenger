package restapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"github.com/undndnwnkk/go-vk-messenger/internal/repository"
	"github.com/undndnwnkk/go-vk-messenger/internal/service"
)

type interruptedChatRepo struct {
	*httpChatRepo
	beforeListMembers func()
	accessChecksLeft  int
}

func (r *interruptedChatRepo) GetByIDForUser(ctx context.Context, id, user string) (*model.Chat, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if r.accessChecksLeft == 0 {
		return nil, repository.ErrChatNotFound
	}
	r.accessChecksLeft--
	return r.httpChatRepo.GetByIDForUser(ctx, id, user)
}

func (r *interruptedChatRepo) ListMembers(ctx context.Context, id string) ([]model.ChatMember, error) {
	r.beforeListMembers()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return r.httpChatRepo.ListMembers(ctx, id)
}

func TestSavedChangesAreBroadcastAfterTheSenderIsGone(t *testing.T) {
	const noLimit = 100
	for _, tc := range []struct {
		name, method, path, body string
		event                    realtime.EventType
		accessChecks             int
		disconnect               bool
	}{
		{"create, sender disconnects", http.MethodPost, httpMessagePath, `{"content":"hi"}`, realtime.EventMessageCreated, noLimit, true},
		{"edit, sender disconnects", http.MethodPatch, httpMessagePath + "/42", `{"content":"hi"}`, realtime.EventMessageEdited, noLimit, true},
		{"delete, sender disconnects", http.MethodDelete, httpMessagePath + "/42", "", realtime.EventMessageDeleted, noLimit, true},
		{"react, sender disconnects", http.MethodPut, httpMessagePath + "/42/reactions/like", "", realtime.EventReactionsUpdated, noLimit, true},
		{"read, reader disconnects", http.MethodPost, "/api/v1/chats/" + httpMessageChat + "/read", `{"message_id":7}`, realtime.EventReadUpdated, noLimit, true},
		{"create, sender removed after the insert", http.MethodPost, httpMessagePath, `{"content":"hi"}`, realtime.EventMessageCreated, 1, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			requestCtx, disconnect := context.WithCancel(ctx)
			defer disconnect()
			chatRepo := &interruptedChatRepo{
				httpChatRepo: &httpChatRepo{
					members:      []model.ChatMember{{UserID: httpMessageUser}, {UserID: wsMessageBob}},
					readAdvanced: true,
				},
				beforeListMembers: func() {
					if tc.disconnect {
						disconnect()
					}
				},
				accessChecksLeft: tc.accessChecks,
			}
			hub := realtime.NewHub()
			jwt := service.NewJWTService("notifier-test", time.Minute)
			user := service.NewUserService(newFakeUserRepo(), jwt)
			chat := service.NewChatService(chatRepo, *user)
			message := service.NewMessageService(&httpMessageRepo{reactionChanged: true}, *chat)
			handler := NewHandler(*user, jwt, fakeHealthChecker{}, *chat, *message, hub)
			server := httptest.NewServer(handler)
			defer server.Close()
			bob := dialWebSocket(t, ctx, server.URL, generateWebSocketToken(t, jwt, wsMessageBob))
			defer bob.CloseNow()
			waitForConnectionCount(t, ctx, hub, wsMessageBob, 1)

			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body)).WithContext(requestCtx)
			req.Header.Set("Authorization", "Bearer "+generateWebSocketToken(t, jwt, httpMessageUser))
			handler.ServeHTTP(httptest.NewRecorder(), req)

			readCtx, cancelRead := context.WithTimeout(ctx, time.Second)
			defer cancelRead()
			_, data, err := bob.Read(readCtx)
			if err != nil {
				t.Fatalf("change was saved but bob got no event: %v", err)
			}
			if !strings.Contains(string(data), `"type":"`+string(tc.event)+`"`) {
				t.Fatalf("event = %s, want %s", data, tc.event)
			}
		})
	}
}
