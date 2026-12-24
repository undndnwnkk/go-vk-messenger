package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestGroupKeepsAnAdminWhenLeavingRacesPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	for _, tc := range []struct {
		name    string
		members []string
		change  func(repo *ChatRepository, chatID string, ids map[string]string) error
		admin   string
	}{
		{"removing the promoted successor", []string{"bob", "carol"}, func(repo *ChatRepository, chatID string, ids map[string]string) error {
			return repo.RemoveMember(ctx, chatID, ids["bob"])
		}, "carol"},
		{"adding a member while the only one leaves", nil, func(repo *ChatRepository, chatID string, ids map[string]string) error {
			return repo.AddMember(ctx, chatID, ids["carol"], model.Member)
		}, "carol"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			pool := newMigratedSchema(t, ctx)
			ids := map[string]string{}
			for _, name := range []string{"alice", "bob", "carol"} {
				id, err := NewUserRepository(pool).Create(ctx, model.User{Username: name, PasswordHash: "hash"})
				if err != nil {
					t.Fatal(err)
				}
				ids[name] = id
			}
			chats := NewChatRepository(pool)
			group, err := chats.CreateGroup(ctx, ids["alice"], "Team", nil)
			if err != nil {
				t.Fatal(err)
			}
			for _, name := range tc.members {
				if err := chats.AddMember(ctx, group.ID, ids[name], model.Member); err != nil {
					t.Fatal(err)
				}
			}

			leaving, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer leaving.Rollback(ctx)
			for _, step := range []struct {
				query string
				args  []any
			}{
				{lockChatQuery, []any{group.ID}},
				{deleteMemberQuery, []any{group.ID, ids["alice"]}},
				{promoteSuccessorQuery, []any{group.ID}},
			} {
				if _, err := leaving.Exec(ctx, step.query, step.args...); err != nil {
					t.Fatal(err)
				}
			}

			changed := make(chan error, 1)
			go func() { changed <- tc.change(chats, group.ID, ids) }()
			select {
			case err := <-changed:
				t.Fatalf("membership changed while another member was leaving: %v", err)
			case <-time.After(200 * time.Millisecond):
			}
			if err := leaving.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err := <-changed; err != nil {
				t.Fatal(err)
			}

			members, err := chats.ListMembers(ctx, group.ID)
			if err != nil {
				t.Fatal(err)
			}
			if len(members) != 1 || members[0].UserID != ids[tc.admin] || members[0].Role != model.Admin {
				t.Fatalf("members = %+v, want only %s as admin", members, tc.admin)
			}
		})
	}
}

func TestRemoveAndAddMemberErrorsPostgres(t *testing.T) {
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
	chats := NewChatRepository(pool)
	group, err := chats.CreateGroup(ctx, ids["alice"], "Team", nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := chats.RemoveMember(ctx, group.ID, ids["bob"]); !errors.Is(err, ErrMemberNotFound) {
		t.Fatalf("remove a missing member: %v", err)
	}
	if err := chats.AddMember(ctx, group.ID, ids["bob"], model.Member); err != nil {
		t.Fatal(err)
	}
	if err := chats.AddMember(ctx, group.ID, ids["bob"], model.Member); !errors.Is(err, ErrMemberAlreadyExists) {
		t.Fatalf("add a member twice: %v", err)
	}
	if member, err := chats.GetMember(ctx, group.ID, ids["bob"]); err != nil || member.Role != model.Member {
		t.Fatalf("added member = %+v, %v", member, err)
	}
}
