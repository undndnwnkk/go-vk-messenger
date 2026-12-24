package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestReactionAndMuteWaitForConcurrentChangesPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	alice, err := NewUserRepository(pool).Create(ctx, model.User{Username: "alice", PasswordHash: "hash"})
	if err != nil {
		t.Fatal(err)
	}
	chats, messages := NewChatRepository(pool), NewMessageRepository(pool)
	group, err := chats.CreateGroup(ctx, alice, "Team", nil)
	if err != nil {
		t.Fatal(err)
	}
	message, err := messages.Create(ctx, group.ID, alice, "hi", nil, nil)
	if err != nil {
		t.Fatal(err)
	}

	commitWhileWaiting := func(t *testing.T, query string, args []any, wait func()) {
		t.Helper()
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		if _, err := tx.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
		done := make(chan struct{})
		go func() {
			defer close(done)
			wait()
		}()
		select {
		case <-done:
			t.Fatal("the change did not wait for the open transaction")
		case <-time.After(200 * time.Millisecond):
		}
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		<-done
	}

	t.Run("a reaction does not land on a message being deleted", func(t *testing.T) {
		var reactErr error
		commitWhileWaiting(t, "UPDATE messages SET deleted_at = now(), content = '' WHERE id = $1", []any{message.ID}, func() {
			_, _, reactErr = messages.SetReaction(ctx, group.ID, alice, message.ID, "like", true)
		})
		if !errors.Is(reactErr, ErrMessageNotFound) {
			t.Fatalf("reaction error = %v, want %v", reactErr, ErrMessageNotFound)
		}
		var reactions int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM message_reactions").Scan(&reactions); err != nil || reactions != 0 {
			t.Fatalf("reactions on the deleted message = %d, %v", reactions, err)
		}
	})

	t.Run("muting twice at once changes the version once", func(t *testing.T) {
		var state *model.ChatMuteState
		var changed bool
		var muteErr error
		commitWhileWaiting(t, "UPDATE chat_members SET muted = true, mute_version = mute_version + 1 WHERE chat_id = $1", []any{group.ID}, func() {
			state, changed, muteErr = chats.SetMute(ctx, group.ID, alice, true)
		})
		if muteErr != nil || changed || !state.Muted || state.Version != 1 {
			t.Fatalf("state = %+v changed = %v err = %v", state, changed, muteErr)
		}
	})
}
