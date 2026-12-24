package restapi

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type countingReader struct {
	io.Reader
	read int64
}

func (r *countingReader) Read(p []byte) (int, error) {
	n, err := r.Reader.Read(p)
	r.read += int64(n)
	return n, err
}

func registerBody(size int) string {
	const prefix, suffix = `{"username":"alice","password":"`, `"}`
	return prefix + strings.Repeat("a", size-len(prefix)-len(suffix)) + suffix
}

func TestRequestBodyLimit(t *testing.T) {
	for _, tc := range []struct {
		name          string
		size          int
		unknownLength bool
		status        int
		code          string
		maxRead       int64
	}{
		{"at the limit", maxBodyBytes, false, http.StatusBadRequest, "invalid_password", maxBodyBytes},
		{"declared length over the limit", maxBodyBytes + 1, false, http.StatusRequestEntityTooLarge, "request_too_large", 0},
		{"unknown length over the limit", 8 * maxBodyBytes, true, http.StatusBadRequest, "invalid_request", maxBodyBytes + 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			handler, _ := newTestHandler(t, newFakeUserRepo())
			body := &countingReader{Reader: strings.NewReader(registerBody(tc.size))}
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", body)
			req.ContentLength = int64(tc.size)
			if tc.unknownLength {
				req.ContentLength = -1
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.status || errorCode(t, rec.Body.Bytes()) != tc.code {
				t.Fatalf("status = %d, body = %.200s", rec.Code, rec.Body)
			}
			if body.read > tc.maxRead {
				t.Fatalf("read %d bytes of the body, want at most %d", body.read, tc.maxRead)
			}
		})
	}
}
