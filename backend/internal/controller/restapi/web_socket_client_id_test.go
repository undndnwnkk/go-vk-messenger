package restapi

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type rawFrame struct {
	Type            string          `json:"type"`
	ClientMessageID string          `json:"client_message_id"`
	Data            json.RawMessage `json:"data"`
	Error           struct {
		Code string `json:"code"`
	} `json:"error"`
}

func readRawFrame(t *testing.T, ctx context.Context, conn *websocket.Conn) rawFrame {
	t.Helper()
	_, data, err := conn.Read(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var frame rawFrame
	if err := json.Unmarshal(data, &frame); err != nil {
		t.Fatal(err)
	}
	return frame
}

func TestWebSocketEchoesClientMessageID(t *testing.T) {
	repo := &httpMessageRepo{}
	handler, token := webSocketMessageHandler(t, repo, nil, httpMessageUser)
	server := httptest.NewServer(handler)
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	conn := dialWebSocket(t, ctx, server.URL, token)
	defer conn.CloseNow()

	writeTextMessage(t, ctx, conn, `{"type":"send_message","data":{"chat_id":"`+httpMessageChat+`","content":"hello","client_message_id":"c-1"}}`)
	ack := readRawFrame(t, ctx, conn)
	var data struct {
		ID              int64  `json:"id"`
		Content         string `json:"content"`
		ClientMessageID string `json:"client_message_id"`
	}
	if err := json.Unmarshal(ack.Data, &data); err != nil {
		t.Fatal(err)
	}
	if ack.Type != "message_ack" || data.ID != 1 || data.Content != "hello" || data.ClientMessageID != "c-1" {
		t.Fatalf("ack = %+v data = %+v", ack, data)
	}

	writeTextMessage(t, ctx, conn, `{"type":"send_message","data":{"chat_id":"`+httpMessageChat+`","content":"  ","client_message_id":"c-2"}}`)
	failure := readRawFrame(t, ctx, conn)
	if failure.Type != "error" || failure.Error.Code != "empty_message" || failure.ClientMessageID != "c-2" {
		t.Fatalf("error frame = %+v", failure)
	}

	writeTextMessage(t, ctx, conn, `{"type":"send_message","data":{"chat_id":"`+httpMessageChat+`","content":" "}}`)
	plain := readRawFrame(t, ctx, conn)
	if plain.Type != "error" || plain.ClientMessageID != "" {
		t.Fatalf("error frame without id = %+v", plain)
	}
}
