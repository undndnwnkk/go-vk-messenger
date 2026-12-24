package realtime

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/redis/go-redis/v9"
)

func TestRedisRelayClosesClientsAfterALostSubscription(t *testing.T) {
	url := os.Getenv("TEST_REDIS_URL")
	if url == "" {
		t.Skip("set TEST_REDIS_URL for Redis integration tests")
	}
	opts, err := redis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	admin := redis.NewClient(opts)
	defer admin.Close()
	named := *opts
	named.ClientName = "resync-" + rand.Text()
	client := redis.NewClient(&named)
	defer client.Close()

	hub := NewHub()
	relay, err := NewRedisRelay(ctx, client, hub, "test:"+rand.Text())
	if err != nil {
		t.Fatal(err)
	}
	defer relay.Close()

	registered := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		bob := NewClient("bob", conn)
		hub.Register(bob)
		defer hub.Unregister(bob)
		close(registered)
		_ = bob.ReadLoop(ctx, func(Event) {})
	}))
	defer server.Close()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	<-registered

	quiet, cancelQuiet := context.WithTimeout(ctx, 200*time.Millisecond)
	<-quiet.Done()
	cancelQuiet()
	if hub.ConnectionCount("bob") != 1 {
		t.Fatal("client was closed although the subscription was never lost")
	}

	killPubSubClient(t, ctx, admin, named.ClientName)

	readCtx, cancelRead := context.WithTimeout(ctx, 5*time.Second)
	defer cancelRead()
	_, _, err = conn.Read(readCtx)
	if status := websocket.CloseStatus(err); status != websocket.StatusServiceRestart {
		t.Fatalf("close status = %d (%v), want %d", status, err, websocket.StatusServiceRestart)
	}
	if hub.ConnectionCount("bob") != 0 {
		t.Fatal("closed client is still registered")
	}
}

func killPubSubClient(t *testing.T, ctx context.Context, admin *redis.Client, name string) {
	t.Helper()
	list, err := admin.Do(ctx, "CLIENT", "LIST", "TYPE", "pubsub").Text()
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range strings.Split(list, "\n") {
		if strings.Contains(line, " name="+name+" ") {
			id := strings.TrimPrefix(strings.Fields(line)[0], "id=")
			if err := admin.Do(ctx, "CLIENT", "KILL", "ID", id).Err(); err != nil {
				t.Fatal(err)
			}
			return
		}
	}
	t.Fatal("subscription connection not found")
}
