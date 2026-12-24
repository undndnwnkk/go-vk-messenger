package service

import (
	"context"
	"time"
)

const (
	LoginLimitPerAddress = 10
	LoginLimitPerUser    = 100
	LoginLimitWindow     = 15 * time.Minute
)

type AttemptCounter interface {
	Take(ctx context.Context, key string, limit int, window time.Duration) (bool, error)
	Clear(ctx context.Context, keys ...string) error
}

type LoginLimiter struct {
	attempts AttemptCounter
}

func NewLoginLimiter(attempts AttemptCounter) *LoginLimiter {
	return &LoginLimiter{attempts: attempts}
}

func (l *LoginLimiter) Check(ctx context.Context, username, address string) (bool, error) {
	byUser, byAddress := loginKeys(username, address)
	allowed, err := l.attempts.Take(ctx, byAddress, LoginLimitPerAddress, LoginLimitWindow)
	if err != nil || !allowed {
		return false, err
	}
	return l.attempts.Take(ctx, byUser, LoginLimitPerUser, LoginLimitWindow)
}

func (l *LoginLimiter) Reset(ctx context.Context, username, address string) error {
	byUser, byAddress := loginKeys(username, address)
	return l.attempts.Clear(ctx, byUser, byAddress)
}

func loginKeys(username, address string) (byUser, byAddress string) {
	byUser = "login:" + username
	return byUser, byUser + ":" + address
}
