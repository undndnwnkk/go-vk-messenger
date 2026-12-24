DB_DRIVER = postgres
DB_USER ?= postgres
DB_PASSWORD ?= postgres
DB_HOST ?= 127.0.0.1
DB_PORT ?= 5432
DB_NAME ?= messenger_db
DB_SSLMODE ?= disable
MIGRATIONS_DIR ?= ./backend/migrations

DB_URL = user=$(DB_USER) password=$(DB_PASSWORD) host=$(DB_HOST) port=$(DB_PORT) dbname=$(DB_NAME) sslmode=$(DB_SSLMODE)
GOOSE = go run github.com/pressly/goose/v3/cmd/goose@latest
BACKEND = cd backend &&
COMPOSE = docker compose $(if $(wildcard backend/.env),--env-file backend/.env)

E2E_PROJECT ?= plover-e2e
E2E_WEB_PORT ?= 18088
E2E_HTTP_PORT ?= 18080
E2E_DB_PORT ?= 15432
E2E_BUILD ?= --build
E2E_COMPOSE = WEB_PORT=$(E2E_WEB_PORT) HTTP_PORT=$(E2E_HTTP_PORT) DB_PORT=$(E2E_DB_PORT) docker compose -p $(E2E_PROJECT)
E2E_RUN = cd frontend && E2E_BASE_URL=http://localhost:$(E2E_WEB_PORT) npx playwright test $(E2E_ARGS)

.PHONY: run test test-race cover vet migrate-up migrate-down migrate-status migrate-create docker-build docker-up docker-down docker-logs docker-ps docker-migrate docker-reset e2e e2e-up e2e-run e2e-down

run:
	$(BACKEND) go run ./cmd/app

test:
	$(BACKEND) go test ./...

test-race:
	$(BACKEND) go test -race ./...

cover:
	$(BACKEND) go test -coverprofile=cover.out ./...
	$(BACKEND) go tool cover -func=cover.out | tail -1

vet:
	$(BACKEND) go vet ./...

migrate-up:
	$(GOOSE) -dir "$(MIGRATIONS_DIR)" "$(DB_DRIVER)" "$(DB_URL)" up

migrate-down:
	$(GOOSE) -dir "$(MIGRATIONS_DIR)" "$(DB_DRIVER)" "$(DB_URL)" down

migrate-status:
	$(GOOSE) -dir "$(MIGRATIONS_DIR)" "$(DB_DRIVER)" "$(DB_URL)" status

migrate-create:
	$(GOOSE) -dir "$(MIGRATIONS_DIR)" create "$(name)" sql

docker-build:
	$(COMPOSE) build

docker-up:
	$(COMPOSE) up -d --build

docker-migrate:
	$(COMPOSE) run --rm migrate

docker-down:
	$(COMPOSE) down

docker-reset:
	$(COMPOSE) down -v

docker-logs:
	$(COMPOSE) logs -f app

docker-ps:
	$(COMPOSE) ps

e2e:
	$(E2E_COMPOSE) up -d $(E2E_BUILD) --wait --wait-timeout 300 || { $(E2E_COMPOSE) logs; $(E2E_COMPOSE) down -v --remove-orphans; exit 1; }
	status=0; ($(E2E_RUN)) || status=$$?; \
	if [ $$status -ne 0 ]; then $(E2E_COMPOSE) logs app web; fi; \
	$(E2E_COMPOSE) down -v --remove-orphans; \
	exit $$status

e2e-up:
	$(E2E_COMPOSE) up -d $(E2E_BUILD) --wait --wait-timeout 300

e2e-run:
	$(E2E_RUN)

e2e-down:
	$(E2E_COMPOSE) down -v --remove-orphans
