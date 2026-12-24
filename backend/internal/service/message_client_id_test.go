package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"github.com/undndnwnkk/go-vk-messenger/internal/repository"
)

func clientID(value string) *string { return &value }

func TestSendStoresClientMessageID(t *testing.T) {
	repo := &messageRepoStub{}
	_, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if err != nil || repo.createCount != 1 || repo.createdClientID == nil || *repo.createdClientID != "c-1" || repo.lookups != 1 {
		t.Fatalf("err=%v creates=%d id=%v lookups=%d", err, repo.createCount, repo.createdClientID, repo.lookups)
	}
}

func TestSendWithoutClientMessageIDSkipsLookup(t *testing.T) {
	repo := &messageRepoStub{}
	if _, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi"}); err != nil {
		t.Fatal(err)
	}
	if repo.lookups != 0 || repo.createdClientID != nil {
		t.Fatalf("lookups=%d id=%v", repo.lookups, repo.createdClientID)
	}
}

func TestSendReplaysAnAlreadySavedClientMessageID(t *testing.T) {
	saved := &model.Message{ID: 42, ChatID: messageChat, SenderID: messageUser, Content: "hi"}
	repo := &messageRepoStub{byClientID: saved}
	now := time.Unix(0, 0)
	limiter := NewMessageRateLimiterWithClock(func() time.Time { return now })
	for range 10 {
		limiter.Allow(messageUser)
	}
	svc := NewMessageServiceWithLimiter(repo, *NewChatService(&chatRepoStub{}, UserService{}), limiter)

	msg, err := svc.Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if err != nil || msg != saved || repo.createCount != 0 {
		t.Fatalf("msg=%v err=%v creates=%d", msg, err, repo.createCount)
	}
}

func TestSendDoesNotReplayToARemovedMember(t *testing.T) {
	repo := &messageRepoStub{byClientID: &model.Message{ID: 42, ChatID: messageChat, SenderID: messageUser, Content: "hi"}}
	msg, err := messageTestService(repo, repository.ErrChatNotFound).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if !errors.Is(err, ErrChatNotFound) || msg != nil || repo.createCount != 0 {
		t.Fatalf("msg=%+v err=%v creates=%d", msg, err, repo.createCount)
	}
}

func TestSendReplaysRegardlessOfChatIDCase(t *testing.T) {
	saved := &model.Message{ID: 42, ChatID: messageChat, SenderID: messageUser, Content: "hi"}
	repo := &messageRepoStub{byClientID: saved}
	msg, err := messageTestService(repo, nil).Send(context.Background(), messageUser, strings.ToUpper(messageChat), model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if err != nil || msg != saved {
		t.Fatalf("msg=%v err=%v", msg, err)
	}
}

func TestSendReportsAMembershipLostDuringTheInsert(t *testing.T) {
	repo := &messageRepoStub{createErr: repository.ErrMemberNotFound}
	if _, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi"}); !errors.Is(err, ErrChatNotFound) {
		t.Fatalf("err = %v, want %v", err, ErrChatNotFound)
	}
}

func TestSendRejectsAClientMessageIDFromAnotherChat(t *testing.T) {
	repo := &messageRepoStub{byClientID: &model.Message{ID: 42, ChatID: "other-chat", SenderID: messageUser}}
	_, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if !errors.Is(err, ErrClientMessageIDConflict) || repo.createCount != 0 {
		t.Fatalf("err=%v creates=%d", err, repo.createCount)
	}
}

func TestSendResolvesAConcurrentDuplicate(t *testing.T) {
	saved := &model.Message{ID: 42, ChatID: messageChat, SenderID: messageUser, Content: "hi"}
	repo := &concurrentDuplicateRepo{messageRepoStub: &messageRepoStub{createErr: repository.ErrDuplicateClientMessageID}, saved: saved}
	svc := NewMessageService(repo, *NewChatService(&chatRepoStub{}, UserService{}))
	msg, err := svc.Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID("c-1")})
	if err != nil || msg != saved {
		t.Fatalf("msg=%v err=%v", msg, err)
	}
}

type concurrentDuplicateRepo struct {
	*messageRepoStub
	saved *model.Message
}

func (r *concurrentDuplicateRepo) GetByClientMessageID(_ context.Context, _, _ string) (*model.Message, error) {
	r.lookups++
	if r.lookups == 1 {
		return nil, repository.ErrMessageNotFound
	}
	return r.saved, nil
}

func TestSendValidatesClientMessageID(t *testing.T) {
	for _, value := range []string{"", strings.Repeat("a", 65), "has space", "slash/"} {
		repo := &messageRepoStub{}
		_, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID(value)})
		if !errors.Is(err, ErrInvalidClientMessageID) || repo.called {
			t.Fatalf("%q: err=%v called=%v", value, err, repo.called)
		}
	}
	repo := &messageRepoStub{}
	if _, err := messageTestService(repo, nil).Send(context.Background(), messageUser, messageChat, model.CreateMessageRequest{Content: "hi", ClientMessageID: clientID(strings.Repeat("aZ0-_", 12))}); err != nil {
		t.Fatal(err)
	}
}
