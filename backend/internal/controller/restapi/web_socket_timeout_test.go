package restapi

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"github.com/undndnwnkk/go-vk-messenger/internal/service"
)

type blockedMessageRepo struct {
	*httpMessageRepo
	entered chan struct{}
}

func (r *blockedMessageRepo) Create(ctx context.Context, _, _, _ string, _ *int64, _ *string) (*model.Message, error) {
	r.entered <- struct{}{}
	<-ctx.Done()
	return nil, ctx.Err()
}

func webSocketTimeoutServer(t *testing.T, repo service.MessageRepositoryInterface, timeouts webSocketTimeouts) (*httptest.Server, *realtime.Hub, string) {
	t.Helper()
	hub := realtime.NewHub()
	jwt := service.NewJWTService("timeout-test", time.Minute)
	user := service.NewUserService(newFakeUserRepo(), jwt)
	chat := service.NewChatService(&httpChatRepo{members: []model.ChatMember{{UserID: httpMessageUser}}}, *user)
	handler := NewHandlerWithOptions(*user, jwt, fakeHealthChecker{}, *chat, *service.NewMessageService(repo, *chat), hub, Options{webSocket: timeouts})
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return server, hub, generateWebSocketToken(t, jwt, httpMessageUser)
}

func TestWebSocketDropsAPeerThatStopsAnswering(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	server, hub, token := webSocketTimeoutServer(t, &httpMessageRepo{}, webSocketTimeouts{pingInterval: 50 * time.Millisecond, ping: 100 * time.Millisecond})
	conn, err := net.Dial("tcp", server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(3 * time.Second))
	fmt.Fprintf(conn, "GET /api/v1/ws HTTP/1.1\r\nHost: test\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nAuthorization: Bearer %s\r\n\r\n", token)
	reader := bufio.NewReader(conn)
	res, err := http.ReadResponse(reader, nil)
	if err != nil || res.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("handshake: %v %v", res, err)
	}
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 1)

	const pingFrame = 0x89
	if first, err := reader.ReadByte(); err != nil || first != pingFrame {
		t.Fatalf("first frame byte = %#x (%v), want a ping", first, err)
	}
	if _, err := io.Copy(io.Discard, reader); err != nil {
		t.Fatalf("connection was not closed after the missed pong: %v", err)
	}
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 0)
}

func TestWebSocketKeepsAPeerThatAnswersPings(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	server, hub, token := webSocketTimeoutServer(t, &httpMessageRepo{}, webSocketTimeouts{pingInterval: 20 * time.Millisecond, ping: time.Second})
	conn := dialWebSocket(t, ctx, server.URL, token)
	defer conn.CloseNow()
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 1)

	delivered := time.AfterFunc(300*time.Millisecond, func() {
		hub.SendToUser(httpMessageUser, []byte(`{"type":"pong"}`))
	})
	defer delivered.Stop()
	if _, data, err := conn.Read(ctx); err != nil || string(data) != `{"type":"pong"}` {
		t.Fatalf("read after many pings: %s %v", data, err)
	}
}

func TestWebSocketSendGivesUpOnABlockedDatabase(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	repo := &blockedMessageRepo{httpMessageRepo: &httpMessageRepo{}, entered: make(chan struct{}, 1)}
	server, hub, token := webSocketTimeoutServer(t, repo, webSocketTimeouts{event: 200 * time.Millisecond})
	send := `{"type":"send_message","data":{"chat_id":"` + httpMessageChat + `","content":"hi","client_message_id":"c-1"}}`

	waiting := dialWebSocket(t, ctx, server.URL, token)
	defer waiting.CloseNow()
	writeTextMessage(t, ctx, waiting, send)
	_, data, err := waiting.Read(ctx)
	if err != nil || !strings.Contains(string(data), `"client_message_id":"c-1"`) || !strings.Contains(string(data), "internal_error") {
		t.Fatalf("reply to a timed out send: %s %v", data, err)
	}
	<-repo.entered
	_ = waiting.CloseNow()
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 0)

	gone := dialWebSocket(t, ctx, server.URL, token)
	writeTextMessage(t, ctx, gone, send)
	<-repo.entered
	_ = gone.CloseNow()
	waitForConnectionCount(t, ctx, hub, httpMessageUser, 0)
}
