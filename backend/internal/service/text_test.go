package service

import (
	"context"
	"errors"
	"testing"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
)

func TestTextThatPostgresCannotStoreIsRejected(t *testing.T) {
	ctx := context.Background()
	for name, text := range map[string]string{"nul byte": "a\x00b", "invalid utf-8": "a\xffb"} {
		t.Run(name, func(t *testing.T) {
			repo := &messageRepoStub{}
			messages := messageTestService(repo, nil)
			if _, err := messages.Send(ctx, messageUser, messageChat, model.CreateMessageRequest{Content: text}); !errors.Is(err, ErrInvalidText) {
				t.Errorf("send: %v", err)
			}
			if _, err := messages.Edit(ctx, messageUser, messageChat, 1, model.EditMessageRequest{Content: text}); !errors.Is(err, ErrInvalidText) {
				t.Errorf("edit: %v", err)
			}
			if _, err := messages.Search(ctx, messageUser, messageChat, text); !errors.Is(err, ErrInvalidText) {
				t.Errorf("message search: %v", err)
			}
			if repo.called {
				t.Error("the text reached the message repository")
			}

			users := newFakeUserRepository()
			userService := NewUserService(users, NewJWTService("test", 1))
			if _, err := userService.SearchUsers(ctx, messageUser, text, 10); !errors.Is(err, ErrInvalidText) {
				t.Errorf("user search: %v", err)
			}
			if _, err := userService.Login(ctx, model.CreateUserRequest{Username: text, Password: "password"}, "192.0.2.1"); !errors.Is(err, ErrInvalidCredentials) {
				t.Errorf("login: %v", err)
			}
			chats := NewChatService(&chatRepoStub{}, *userService)
			if _, err := chats.CreateGroupChat(ctx, messageUser, model.CreateGroupChat{Title: text}); !errors.Is(err, ErrInvalidTitle) {
				t.Errorf("group title: %v", err)
			}
		})
	}
}
