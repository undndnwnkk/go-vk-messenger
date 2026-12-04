package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestMessageClientIDPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	chats := NewChatRepository(pool)
	users := NewUserRepository(pool)
	messages := NewMessageRepository(pool)

	alice, err := users.Create(ctx, model.User{Username: "alice", PasswordHash: "hash"})
	if err != nil {
		t.Fatal(err)
	}
	bob, err := users.Create(ctx, model.User{Username: "bob", PasswordHash: "hash"})
	if err != nil {
		t.Fatal(err)
	}
	chat, err := chats.GetOrCreateDirect(ctx, alice, bob)
	if err != nil {
		t.Fatal(err)
	}
	id := "client-1"

	first, err := messages.Create(ctx, chat.ID, alice, "hello", nil, &id)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := messages.Create(ctx, chat.ID, alice, "hello", nil, &id); !errors.Is(err, ErrDuplicateClientMessageID) {
		t.Fatalf("duplicate err = %v", err)
	}
	found, err := messages.GetByClientMessageID(ctx, alice, id)
	if err != nil || found.ID != first.ID || found.Content != "hello" {
		t.Fatalf("found=%+v err=%v", found, err)
	}
	if _, err := messages.GetByClientMessageID(ctx, bob, id); !errors.Is(err, ErrMessageNotFound) {
		t.Fatalf("other sender lookup err = %v", err)
	}
	if _, err := messages.Create(ctx, chat.ID, bob, "same id, other sender", nil, &id); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if _, err := messages.Create(ctx, chat.ID, alice, "no id", nil, nil); err != nil {
			t.Fatal(err)
		}
	}
}
