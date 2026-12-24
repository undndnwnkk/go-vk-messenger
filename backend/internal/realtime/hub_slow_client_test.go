package realtime

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func TestHubClosesTheConnectionOfASlowClient(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	hub := NewHub()
	registered := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		slow := NewClient("bob", conn)
		hub.Register(slow)
		close(registered)
		_ = slow.ReadLoop(ctx, func(Event) {})
	}))
	defer server.Close()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	<-registered

	for range sendBufferSize + 1 {
		hub.SendToUser("bob", []byte("event"))
	}

	if _, _, err := conn.Read(ctx); websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("close status = %v (%v), want %v", websocket.CloseStatus(err), err, websocket.StatusPolicyViolation)
	}
	if hub.ConnectionCount("bob") != 0 || hub.SlowClients() != 1 {
		t.Fatalf("connections = %d, slow clients = %v", hub.ConnectionCount("bob"), hub.SlowClients())
	}
}
