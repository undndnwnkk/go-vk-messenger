# 0019. Limit login attempts per username and client address

Status: accepted (2026-12-25)

## Context

`POST /auth/login` accepted any number of passwords. Usernames are not secret here:
user search shows them. Only the cost of bcrypt slowed an attacker down.

## Decision

- Two sliding windows of 15 minutes: 10 attempts per username and client address,
  100 per username from all addresses. The first stops one attacker, the second
  one who changes addresses.
- The username alone is not enough for the strict limit: anyone could lock another
  user out with ten requests. An attempt refused by the first window does not reach
  the second, so one address cannot use up the common limit either.
- An attempt is counted before the password is checked, and a successful login
  clears both windows. Counting failures afterwards would let parallel requests
  pass the check together.
- Unknown usernames are limited like existing ones, so 429 does not tell whether an
  account exists.
- The counters live in Redis next to the message limit, or in memory without
  `REDIS_URL`. If Redis is down, login returns 503 instead of skipping the limit.
- `X-Forwarded-For` is used only when the peer is in `TRUSTED_PROXIES`, and only its
  last entry, which nginx added itself. Everything before it can be forged.
- IPv6 addresses count as their /64 network, because one client usually owns all of it.

## Consequences

- An attacker with ten or more addresses can still lock a user out of new logins for
  15 minutes. Existing sessions keep working.
- People behind one address share the strict limit only for the same username.
- Behind a second proxy, the last entry is that proxy, and its clients share the
  strict limit.
- One password tried on many usernames is not limited. That needs a limit per
  address at the proxy.
