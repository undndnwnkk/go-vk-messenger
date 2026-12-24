package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func newMembershipGroup(t *testing.T, ctx context.Context, pool *pgxpool.Pool) (string, map[string]string) {
	t.Helper()
	ids := map[string]string{}
	for _, name := range []string{"alice", "bob"} {
		id, err := NewUserRepository(pool).Create(ctx, model.User{Username: name, PasswordHash: "hash"})
		if err != nil {
			t.Fatal(err)
		}
		ids[name] = id
	}
	group, err := NewChatRepository(pool).CreateGroup(ctx, ids["alice"], "Team", []string{ids["bob"]})
	if err != nil {
		t.Fatal(err)
	}
	return group.ID, ids
}

func TestRemovedMemberCannotWritePostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	group, ids := newMembershipGroup(t, ctx, pool)
	messages := NewMessageRepository(pool)

	own, err := messages.Create(ctx, group, ids["bob"], "before removal", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	missing := own.ID + 100
	if _, err := messages.Create(ctx, group, ids["bob"], "reply", &missing, nil); !errors.Is(err, ErrMessageNotFound) {
		t.Fatalf("member replying to a missing message: %v", err)
	}
	if err := NewChatRepository(pool).RemoveMember(ctx, group, ids["bob"]); err != nil {
		t.Fatal(err)
	}

	for name, write := range map[string]func() error{
		"create": func() error {
			_, err := messages.Create(ctx, group, ids["bob"], "after removal", nil, nil)
			return err
		},
		"reply": func() error {
			_, err := messages.Create(ctx, group, ids["bob"], "after removal", &own.ID, nil)
			return err
		},
		"edit": func() error {
			_, err := messages.Edit(ctx, group, ids["bob"], own.ID, "after removal")
			return err
		},
		"delete": func() error {
			_, err := messages.Delete(ctx, group, ids["bob"], own.ID)
			return err
		},
		"react": func() error {
			_, _, err := messages.SetReaction(ctx, group, ids["bob"], own.ID, "like", true)
			return err
		},
	} {
		if err := write(); !errors.Is(err, ErrMemberNotFound) {
			t.Errorf("%s by a removed member: err = %v, want %v", name, err, ErrMemberNotFound)
		}
	}

	page, err := messages.ListBefore(ctx, group, nil, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(page) != 1 || page[0].Content != "before removal" || page[0].Edited || page[0].Deleted || len(page[0].Reactions) != 0 {
		t.Fatalf("history after rejected writes = %+v", page)
	}
}

func TestWritesWaitForAConcurrentRemovalPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	for name, write := range map[string]func(*MessageRepository, string, string, int64) error{
		"send": func(r *MessageRepository, chatID, userID string, _ int64) error {
			_, err := r.Create(ctx, chatID, userID, "racing", nil, nil)
			return err
		},
		"edit": func(r *MessageRepository, chatID, userID string, id int64) error {
			_, err := r.Edit(ctx, chatID, userID, id, "racing")
			return err
		},
		"react": func(r *MessageRepository, chatID, userID string, id int64) error {
			_, _, err := r.SetReaction(ctx, chatID, userID, id, "like", true)
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			pool := newMigratedSchema(t, ctx)
			group, ids := newMembershipGroup(t, ctx, pool)
			messages := NewMessageRepository(pool)
			own, err := messages.Create(ctx, group, ids["bob"], "mine", nil, nil)
			if err != nil {
				t.Fatal(err)
			}
			removal, err := pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer removal.Rollback(ctx)
			if _, err := removal.Exec(ctx, deleteMemberQuery, group, ids["bob"]); err != nil {
				t.Fatal(err)
			}

			written := make(chan error, 1)
			go func() { written <- write(messages, group, ids["bob"], own.ID) }()
			select {
			case err := <-written:
				t.Fatalf("write finished while the removal was still open: %v", err)
			case <-time.After(200 * time.Millisecond):
			}
			if err := removal.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err := <-written; !errors.Is(err, ErrMemberNotFound) {
				t.Fatalf("write after the removal committed: %v", err)
			}
		})
	}
}

func TestSendDoesNotDeadlockWithLeavingPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	group, ids := newMembershipGroup(t, ctx, pool)

	leaving, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer leaving.Rollback(ctx)
	if _, err := leaving.Exec(ctx, lockChatQuery, group); err != nil {
		t.Fatal(err)
	}
	sendCtx, cancelSend := context.WithTimeout(ctx, 2*time.Second)
	defer cancelSend()
	if _, err := NewMessageRepository(pool).Create(sendCtx, group, ids["bob"], "while the chat row is locked", nil, nil); err != nil {
		t.Fatalf("send blocked by the lock LeaveGroup takes: %v", err)
	}
}
