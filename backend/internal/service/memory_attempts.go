package service

import (
	"context"
	"sync"
	"time"
)

const attemptSweepInterval = time.Minute

type MemoryAttempts struct {
	mu        sync.Mutex
	now       func() time.Time
	keys      map[string]attemptLog
	nextSweep time.Time
}

type attemptLog struct {
	times   []time.Time
	expires time.Time
}

func NewMemoryAttempts(now func() time.Time) *MemoryAttempts {
	return &MemoryAttempts{now: now, keys: make(map[string]attemptLog)}
}

func (a *MemoryAttempts) Take(_ context.Context, key string, limit int, window time.Duration) (bool, error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	now := a.now()
	a.sweep(now)
	cutoff := now.Add(-window)
	recent := a.keys[key].times[:0]
	for _, attempt := range a.keys[key].times {
		if attempt.After(cutoff) {
			recent = append(recent, attempt)
		}
	}
	allowed := len(recent) < limit
	if allowed {
		recent = append(recent, now)
	}
	a.keys[key] = attemptLog{times: recent, expires: recent[len(recent)-1].Add(window)}
	return allowed, nil
}

func (a *MemoryAttempts) Clear(_ context.Context, keys ...string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, key := range keys {
		delete(a.keys, key)
	}
	return nil
}

func (a *MemoryAttempts) sweep(now time.Time) {
	if now.Before(a.nextSweep) {
		return
	}
	for key, entry := range a.keys {
		if !entry.expires.After(now) {
			delete(a.keys, key)
		}
	}
	a.nextSweep = now.Add(attemptSweepInterval)
}
