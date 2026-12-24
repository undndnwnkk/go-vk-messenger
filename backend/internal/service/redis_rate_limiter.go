package service

import (
	"context"
	"crypto/rand"
	"time"

	"github.com/redis/go-redis/v9"
)

type RedisRateLimiter struct {
	client *redis.Client
	prefix string
}

func NewRedisRateLimiter(client *redis.Client, prefix string) *RedisRateLimiter {
	return &RedisRateLimiter{client: client, prefix: prefix}
}

func (l *RedisRateLimiter) Check(ctx context.Context, userID string) (bool, error) {
	return l.Take(ctx, userID, MessageRateLimitCount, MessageRateLimitWindow)
}

func (l *RedisRateLimiter) Take(ctx context.Context, key string, limit int, window time.Duration) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	allowed, err := slidingWindowScript.Run(ctx, l.client, []string{l.key(key)}, window.Milliseconds(), limit, rand.Text()).Int()
	return allowed == 1, err
}

func (l *RedisRateLimiter) Clear(ctx context.Context, keys ...string) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	full := make([]string, len(keys))
	for i, key := range keys {
		full[i] = l.key(key)
	}
	return l.client.Del(ctx, full...).Err()
}

func (l *RedisRateLimiter) key(name string) string {
	return l.prefix + ":rate:" + name
}

var slidingWindowScript = redis.NewScript(`
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local window = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 1
`)
