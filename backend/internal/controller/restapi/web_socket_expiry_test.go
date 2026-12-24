package restapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"github.com/undndnwnkk/go-vk-messenger/internal/service"
)

func TestWebSocketClosesWhenTheTokenExpires(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	hub := realtime.NewHub()
	repo := &httpMessageRepo{}
	short := service.NewJWTService("expiry-test", 2*time.Second)
	long := service.NewJWTService("expiry-test", time.Minute)
	user := service.NewUserService(newFakeUserRepo(), short)
	chat := service.NewChatService(&httpChatRepo{members: []model.ChatMember{{UserID: httpMessageUser}}}, *user)
	server := httptest.NewServer(NewHandler(*user, short, fakeHealthChecker{}, *chat, *service.NewMessageService(repo, *chat), hub))
	defer server.Close()

	token := generateWebSocketToken(t, short, httpMessageUser)
	expiring := dialWebSocket(t, ctx, server.URL, token)
	defer expiring.CloseNow()
	lasting := dialWebSocket(t, ctx, server.URL, generateWebSocketToken(t, long, httpMessageUser))
	defer lasting.CloseNow()
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 2)

	writeTextMessage(t, ctx, expiring, `{"type":"ping"}`)
	assertWebSocketEvent(t, ctx, expiring, "pong", "")
	assertClosedWithStatus(t, ctx, expiring, websocket.StatusPolicyViolation)
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 1)

	writeTextMessage(t, ctx, lasting, `{"type":"ping"}`)
	assertWebSocketEvent(t, ctx, lasting, "pong", "")

	_, res, err := websocket.Dial(ctx, server.URL+"/api/v1/ws", &websocket.DialOptions{HTTPHeader: http.Header{"Authorization": {"Bearer " + token}}})
	if err == nil || res == nil || res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("reconnect with the expired token: res=%v err=%v", res, err)
	}
}
