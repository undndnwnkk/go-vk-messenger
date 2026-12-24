package restapi

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/undndnwnkk/go-vk-messenger/internal/realtime"
	"github.com/undndnwnkk/go-vk-messenger/internal/service"
)

func loginLimitHandler(t *testing.T, trusted ...netip.Prefix) http.Handler {
	t.Helper()
	jwt := service.NewJWTService("test-secret", time.Hour)
	user := service.NewUserService(newFakeUserRepo(), jwt)
	return NewHandlerWithOptions(*user, jwt, fakeHealthChecker{}, service.ChatService{}, service.MessageService{}, realtime.NewHub(), Options{TrustedProxies: trusted})
}

func loginFrom(handler http.Handler, remote, forwardedFor string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(`{"username":"alice","password":"wrongpassword"}`))
	req.RemoteAddr = remote
	if forwardedFor != "" {
		req.Header.Set("X-Forwarded-For", forwardedFor)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func TestLoginLimitIgnoresForgedForwardedFor(t *testing.T) {
	handler := loginLimitHandler(t)
	for i := range service.LoginLimitPerAddress {
		if rec := loginFrom(handler, "192.0.2.1:5000", fmt.Sprintf("198.51.100.%d", i)); rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d status = %d, want 401", i+1, rec.Code)
		}
	}
	rec := loginFrom(handler, "192.0.2.1:5001", "203.0.113.9")
	if rec.Code != http.StatusTooManyRequests || !strings.Contains(rec.Body.String(), `"too_many_login_attempts"`) {
		t.Fatalf("status = %d, body = %s, want 429 too_many_login_attempts", rec.Code, rec.Body.String())
	}
}

func TestLoginLimitSeparatesClientsBehindTheProxy(t *testing.T) {
	handler := loginLimitHandler(t, netip.MustParsePrefix("172.16.0.0/12"))
	const proxy = "172.20.0.5:5000"
	for i := range service.LoginLimitPerAddress {
		if rec := loginFrom(handler, proxy, fmt.Sprintf("10.0.0.%d, 192.0.2.1", i)); rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d status = %d, want 401", i+1, rec.Code)
		}
	}
	if rec := loginFrom(handler, proxy, "10.0.0.99, 192.0.2.1"); rec.Code != http.StatusTooManyRequests {
		t.Fatalf("same client status = %d, want 429", rec.Code)
	}
	if rec := loginFrom(handler, proxy, "192.0.2.2"); rec.Code != http.StatusUnauthorized {
		t.Fatalf("another client behind the proxy status = %d, want 401", rec.Code)
	}
}

func TestClientAddress(t *testing.T) {
	trusted := []netip.Prefix{netip.MustParsePrefix("172.16.0.0/12")}
	tests := []struct {
		name, remote string
		forwarded    []string
		want         string
	}{
		{name: "direct", remote: "192.0.2.1:5000", want: "192.0.2.1"},
		{name: "direct with a forged header", remote: "192.0.2.1:5000", forwarded: []string{"10.0.0.1"}, want: "192.0.2.1"},
		{name: "proxy", remote: "172.20.0.5:5000", forwarded: []string{"192.0.2.1"}, want: "192.0.2.1"},
		{name: "proxy appends to a forged list", remote: "172.20.0.5:5000", forwarded: []string{"10.0.0.1, 192.0.2.1"}, want: "192.0.2.1"},
		{name: "last header wins", remote: "172.20.0.5:5000", forwarded: []string{"10.0.0.1", "192.0.2.1"}, want: "192.0.2.1"},
		{name: "proxy without the header", remote: "172.20.0.5:5000", want: "172.20.0.5"},
		{name: "proxy with garbage", remote: "172.20.0.5:5000", forwarded: []string{"unknown"}, want: "172.20.0.5"},
		{name: "mapped proxy address", remote: "[::ffff:172.20.0.5]:5000", forwarded: []string{"192.0.2.1"}, want: "192.0.2.1"},
		{name: "IPv6 is grouped by network", remote: "[2001:db8:1:2:3:4:5:6]:5000", want: "2001:db8:1:2::/64"},
		{name: "not an address", remote: "pipe", want: "pipe"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/", nil)
			req.RemoteAddr = tt.remote
			for _, value := range tt.forwarded {
				req.Header.Add("X-Forwarded-For", value)
			}
			if got := clientAddress(req, trusted); got != tt.want {
				t.Fatalf("clientAddress = %q, want %q", got, tt.want)
			}
		})
	}
}
