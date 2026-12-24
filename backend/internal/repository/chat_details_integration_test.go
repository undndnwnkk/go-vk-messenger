package repository

import (
	"context"
	"reflect"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestChatDetailsMatchTheChatListPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	ids := map[string]string{}
	for _, name := range []string{"alice", "bob"} {
		id, err := NewUserRepository(pool).Create(ctx, model.User{Username: name, PasswordHash: "hash"})
		if err != nil {
			t.Fatal(err)
		}
		ids[name] = id
	}
	chats, messages := NewChatRepository(pool), NewMessageRepository(pool)
	group, err := chats.CreateGroup(ctx, ids["alice"], "Team", []string{ids["bob"]})
	if err != nil {
		t.Fatal(err)
	}
	sent := make([]int64, 0, 4)
	for range 4 {
		message, err := messages.Create(ctx, group.ID, ids["alice"], "hi", nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		sent = append(sent, message.ID)
	}
	if _, _, err := chats.MarkRead(ctx, group.ID, ids["bob"], sent[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := messages.Delete(ctx, group.ID, ids["alice"], sent[1]); err != nil {
		t.Fatal(err)
	}

	for name, unread := range map[string]int64{"alice": 0, "bob": 2} {
		list, err := chats.ListByUser(ctx, ids[name])
		if err != nil || len(list) != 1 {
			t.Fatalf("%s: list = %+v, %v", name, list, err)
		}
		details, err := chats.GetByIDForUser(ctx, group.ID, ids[name])
		if err != nil {
			t.Fatal(err)
		}
		if details.UnreadCount != unread {
			t.Errorf("%s: unread_count = %d, want %d", name, details.UnreadCount, unread)
		}
		if !reflect.DeepEqual(*details, list[0]) {
			t.Errorf("%s: details = %+v, list item = %+v", name, *details, list[0])
		}
	}
}
