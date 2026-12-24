package service

import (
	"context"
	"time"
)

type MessageLimiter interface {
	Check(context.Context, string) (bool, error)
}

const (
	MessageRateLimitCount  = 10
	MessageRateLimitWindow = 5 * time.Second
)

type MessageRateLimiter struct {
	attempts *MemoryAttempts
}

func NewMessageRateLimiter() *MessageRateLimiter {
	return NewMessageRateLimiterWithClock(time.Now)
}

func NewMessageRateLimiterWithClock(now func() time.Time) *MessageRateLimiter {
	return &MessageRateLimiter{attempts: NewMemoryAttempts(now)}
}

func (l *MessageRateLimiter) Check(ctx context.Context, userID string) (bool, error) {
	return l.attempts.Take(ctx, userID, MessageRateLimitCount, MessageRateLimitWindow)
}

func (l *MessageRateLimiter) Allow(userID string) bool {
	allowed, _ := l.Check(context.Background(), userID)
	return allowed
}
