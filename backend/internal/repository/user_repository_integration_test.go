package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestUserRepositoryPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	repo := NewUserRepository(newMigratedSchema(t, ctx))

	id, err := repo.Create(ctx, model.User{
		Username:     "repo_test",
		PasswordHash: "hashed-password",
	})
	if err != nil {
		t.Fatalf("Create returned error: %v", err)
	}
	if id == "" {
		t.Fatal("Create returned empty id")
	}

	user, err := repo.GetByUsername(ctx, "repo_test")
	if err != nil {
		t.Fatalf("GetByUsername returned error: %v", err)
	}
	if user.ID != id || user.Username != "repo_test" || user.PasswordHash != "hashed-password" {
		t.Fatalf("GetByUsername returned unexpected user: %#v", user)
	}

	if _, err := repo.Create(ctx, model.User{Username: "repo_test", PasswordHash: "another-hash"}); !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("duplicate Create error = %v, want %v", err, ErrUsernameTaken)
	}
	if _, err := repo.GetByUsername(ctx, "nobody"); !errors.Is(err, ErrUserNotFound) {
		t.Fatalf("GetByUsername for a missing user = %v, want %v", err, ErrUserNotFound)
	}
}
