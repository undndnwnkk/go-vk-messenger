package repository

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestMessageSearchTreatsWildcardsAsTextPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	pool := newMigratedSchema(t, ctx)
	alice, err := NewUserRepository(pool).Create(ctx, model.User{Username: "alice", PasswordHash: "hash"})
	if err != nil {
		t.Fatal(err)
	}
	group, err := NewChatRepository(pool).CreateGroup(ctx, alice, "Notes", nil)
	if err != nil {
		t.Fatal(err)
	}
	messages := NewMessageRepository(pool)
	for _, content := range []string{"plain text", "100% done", "snake_case", `C:\temp`} {
		if _, err := messages.Create(ctx, group.ID, alice, content, nil, nil); err != nil {
			t.Fatal(err)
		}
	}
	for query, want := range map[string][]string{
		"%":     {"100% done"},
		"_":     {"snake_case"},
		`\`:     {`C:\temp`},
		"0% D":  {"100% done"},
		"PLAIN": {"plain text"},
		"p%n":   {},
	} {
		found, err := messages.Search(ctx, group.ID, query, 50)
		if err != nil {
			t.Fatalf("search %q: %v", query, err)
		}
		got := []string{}
		for _, message := range found {
			got = append(got, message.Content)
		}
		if !slices.Equal(got, want) {
			t.Errorf("search %q = %q, want %q", query, got, want)
		}
	}
}
