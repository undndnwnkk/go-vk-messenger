FROM golang:1.26-alpine AS builder

WORKDIR /src

ENV CGO_ENABLED=0 GOOS=linux

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/go-vk-messenger ./cmd/app
RUN go build -trimpath -ldflags="-s -w" -o /out/go-vk-messenger-migrate ./cmd/migrate

FROM alpine:3.24 AS migrate

RUN apk upgrade --no-cache && addgroup -g 10001 -S app && adduser -u 10001 -S app -G app
WORKDIR /app

COPY --from=builder /out/go-vk-messenger-migrate /app/go-vk-messenger-migrate
COPY migrations /migrations

USER 10001:10001
ENTRYPOINT ["/app/go-vk-messenger-migrate"]

FROM alpine:3.24 AS app

RUN apk upgrade --no-cache && addgroup -g 10001 -S app && adduser -u 10001 -S app -G app
WORKDIR /app

COPY --from=builder /out/go-vk-messenger /app/go-vk-messenger

USER 10001:10001
EXPOSE 8080 9090

ENTRYPOINT ["/app/go-vk-messenger"]
