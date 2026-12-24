package service

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/model"
	"golang.org/x/crypto/bcrypt"
)

const loginAddress = "192.0.2.1"

type countingUserRepository struct {
	*fakeUserRepository
	lookups atomic.Int64
}

func (r *countingUserRepository) GetByUsername(ctx context.Context, username string) (*model.User, error) {
	r.lookups.Add(1)
	return r.fakeUserRepository.GetByUsername(ctx, username)
}

type loginFixture struct {
	svc  *UserService
	repo *countingUserRepository
	now  time.Time
}

func newLoginFixture(t *testing.T, usernames ...string) *loginFixture {
	t.Helper()
	f := &loginFixture{
		repo: &countingUserRepository{fakeUserRepository: newFakeUserRepository()},
		now:  time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC),
	}
	limiter := NewLoginLimiter(NewMemoryAttempts(func() time.Time { return f.now }))
	f.svc = NewUserServiceWithLimiter(f.repo, NewJWTService("test-secret", time.Hour), limiter)
	hash, err := bcrypt.GenerateFromPassword([]byte("verysecret"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	for _, username := range usernames {
		if _, err := f.repo.Create(context.Background(), model.User{Username: username, PasswordHash: string(hash)}); err != nil {
			t.Fatalf("create %s: %v", username, err)
		}
	}
	return f
}

func (f *loginFixture) login(username, password, address string) error {
	_, err := f.svc.Login(context.Background(), model.CreateUserRequest{Username: username, Password: password}, address)
	return err
}

func (f *loginFixture) exhaust(t *testing.T, username, address string) {
	t.Helper()
	for i := range LoginLimitPerAddress {
		if err := f.login(username, "wrongpassword", address); !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("attempt %d error = %v, want invalid credentials", i+1, err)
		}
	}
}

func TestLoginStopsPasswordGuessing(t *testing.T) {
	f := newLoginFixture(t, "alice", "bob")
	f.exhaust(t, "alice", loginAddress)

	checked := f.repo.lookups.Load()
	for _, username := range []string{"alice", " ALICE "} {
		if err := f.login(username, "verysecret", loginAddress); !errors.Is(err, ErrTooManyLogins) {
			t.Fatalf("login as %q over the limit error = %v, want too many logins", username, err)
		}
	}
	if f.repo.lookups.Load() != checked {
		t.Fatal("a refused attempt still checked the password")
	}
	if err := f.login("alice", "verysecret", "198.51.100.7"); err != nil {
		t.Fatalf("the owner is locked out at another address: %v", err)
	}
	if err := f.login("bob", "verysecret", loginAddress); err != nil {
		t.Fatalf("another user is locked out: %v", err)
	}
}

func TestLoginLimitExpires(t *testing.T) {
	f := newLoginFixture(t, "alice")
	f.exhaust(t, "alice", loginAddress)

	f.now = f.now.Add(LoginLimitWindow - time.Second)
	if err := f.login("alice", "verysecret", loginAddress); !errors.Is(err, ErrTooManyLogins) {
		t.Fatalf("login before the window ends error = %v, want too many logins", err)
	}
	f.now = f.now.Add(2 * time.Second)
	if err := f.login("alice", "verysecret", loginAddress); err != nil {
		t.Fatalf("login after the window: %v", err)
	}
}

func TestSuccessfulLoginResetsTheLimit(t *testing.T) {
	f := newLoginFixture(t, "alice")
	for range 2 {
		for range LoginLimitPerAddress - 1 {
			if err := f.login("alice", "wrongpassword", loginAddress); !errors.Is(err, ErrInvalidCredentials) {
				t.Fatalf("wrong password error = %v, want invalid credentials", err)
			}
		}
		if err := f.login("alice", "verysecret", loginAddress); err != nil {
			t.Fatalf("login within the limit: %v", err)
		}
	}
}

func TestLoginLimitCoversManyAddresses(t *testing.T) {
	f := newLoginFixture(t)
	for i := range LoginLimitPerUser {
		if err := f.login("ghost", "wrongpassword", fmt.Sprintf("198.51.100.%d", i)); !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("attempt %d error = %v, want invalid credentials", i+1, err)
		}
	}
	if err := f.login("ghost", "wrongpassword", "203.0.113.1"); !errors.Is(err, ErrTooManyLogins) {
		t.Fatalf("login from a fresh address error = %v, want too many logins", err)
	}
}

func TestOneAddressCannotUseUpTheUserLimit(t *testing.T) {
	f := newLoginFixture(t, "alice")
	for range LoginLimitPerUser * 2 {
		_ = f.login("alice", "wrongpassword", loginAddress)
	}
	if err := f.login("alice", "verysecret", "198.51.100.7"); err != nil {
		t.Fatalf("one address locked the user out everywhere: %v", err)
	}
}

func TestParallelLoginsCannotPassTheLimit(t *testing.T) {
	f := newLoginFixture(t)
	var checked atomic.Int64
	var wg sync.WaitGroup
	for range LoginLimitPerAddress * 5 {
		wg.Go(func() {
			if err := f.login("ghost", "wrongpassword", loginAddress); errors.Is(err, ErrInvalidCredentials) {
				checked.Add(1)
			}
		})
	}
	wg.Wait()
	if checked.Load() != LoginLimitPerAddress || f.repo.lookups.Load() != LoginLimitPerAddress {
		t.Fatalf("checked passwords = %d, lookups = %d, want %d", checked.Load(), f.repo.lookups.Load(), LoginLimitPerAddress)
	}
}

type unavailableAttempts struct{}

func (unavailableAttempts) Take(context.Context, string, int, time.Duration) (bool, error) {
	return false, errors.New("private connection error")
}

func (unavailableAttempts) Clear(context.Context, ...string) error {
	return errors.New("private connection error")
}

func TestLoginFailsClosedWithoutTheLimiter(t *testing.T) {
	f := newLoginFixture(t, "alice")
	f.svc.loginLimiter = NewLoginLimiter(unavailableAttempts{})
	if err := f.login("alice", "verysecret", loginAddress); !errors.Is(err, ErrRateLimiterUnavailable) {
		t.Fatalf("login error = %v, want rate limiter unavailable", err)
	}
	if f.repo.lookups.Load() != 0 {
		t.Fatal("the password was checked without a limit")
	}
}

func TestMemoryAttemptsForgetExpiredKeys(t *testing.T) {
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)
	attempts := NewMemoryAttempts(func() time.Time { return now })
	ctx := context.Background()
	for i := range 1000 {
		if ok, err := attempts.Take(ctx, fmt.Sprintf("short-%d", i), 1, time.Second); err != nil || !ok {
			t.Fatalf("take %d ok=%v err=%v", i, ok, err)
		}
	}
	if ok, err := attempts.Take(ctx, "long", 1, time.Hour); err != nil || !ok {
		t.Fatalf("take long ok=%v err=%v", ok, err)
	}
	now = now.Add(attemptSweepInterval)
	if ok, err := attempts.Take(ctx, "long", 1, time.Hour); err != nil || ok {
		t.Fatalf("take long again ok=%v err=%v, want refused", ok, err)
	}
	if len(attempts.keys) != 1 {
		t.Fatalf("keys after the sweep = %d, want 1", len(attempts.keys))
	}
}
