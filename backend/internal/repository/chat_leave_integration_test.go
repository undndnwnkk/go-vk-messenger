package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestLeaveGroupPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	chats := NewChatRepository(pool)
	users := NewUserRepository(pool)

	ids := map[string]string{}
	for _, name := range []string{"owner", "first", "second"} {
		id, err := users.Create(ctx, model.User{Username: name, PasswordHash: "hash"})
		if err != nil {
			t.Fatal(err)
		}
		ids[name] = id
	}
	group, err := chats.CreateGroup(ctx, ids["owner"], "Team", nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"first", "second"} {
		if err := chats.AddMember(ctx, group.ID, ids[name], model.Member); err != nil {
			t.Fatal(err)
		}
		time.Sleep(5 * time.Millisecond)
	}
	roles := func() map[string]model.ChatRole {
		t.Helper()
		members, err := chats.ListMembers(ctx, group.ID)
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]model.ChatRole{}
		for _, member := range members {
			out[member.Username] = member.Role
		}
		return out
	}

	if err := chats.LeaveGroup(ctx, group.ID, ids["second"]); err != nil {
		t.Fatal(err)
	}
	if got := roles(); len(got) != 2 || got["owner"] != model.Admin || got["first"] != model.Member {
		t.Fatalf("after member left: %v", got)
	}

	if err := chats.LeaveGroup(ctx, group.ID, ids["owner"]); err != nil {
		t.Fatal(err)
	}
	if got := roles(); len(got) != 1 || got["first"] != model.Admin {
		t.Fatalf("last admin left without a successor: %v", got)
	}

	if err := chats.LeaveGroup(ctx, group.ID, ids["owner"]); !errors.Is(err, ErrMemberNotFound) {
		t.Fatalf("second leave err = %v", err)
	}
	if err := chats.LeaveGroup(ctx, group.ID, ids["first"]); err != nil {
		t.Fatal(err)
	}
	if got := roles(); len(got) != 0 {
		t.Fatalf("members after everyone left: %v", got)
	}
}
