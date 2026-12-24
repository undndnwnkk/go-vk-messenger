# Plover · Go VK Messenger

[![Backend](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/backend.yml/badge.svg?branch=main)](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/backend.yml)
[![Frontend](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/frontend.yml/badge.svg?branch=main)](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/frontend.yml)
[![Containers](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/containers.yml/badge.svg?branch=main)](https://github.com/undndnwnkk/go-vk-messenger/actions/workflows/containers.yml)
![Coverage](https://img.shields.io/badge/coverage-79.1%25-brightgreen)

Plover — мессенджер реального времени: бэкенд на Go (REST и WebSocket, PostgreSQL, Redis) и веб-клиент на React. Личные и групповые чаты, ответы, правка и удаление, реакции, отметки о прочтении, счётчики непрочитанного, поиск по переписке, отправка без сети с автоматическим переподключением, светлая и тёмная темы, полная поддержка клавиатуры и скринридеров. Всё поднимается одной командой `docker compose up`.

English documentation: [README.md](README.md).

## Скриншоты

| | |
| --- | --- |
| ![Личный чат с ответом, реакциями, правкой и отметками о прочтении](docs/screenshots/chat-light.png) | ![Групповой чат с панелью информации о группе в тёмной теме](docs/screenshots/group-dark.png) |
| ![Действия с сообщением: быстрые реакции, ответ и другие](docs/screenshots/message-menu.png) | ![Вход](docs/screenshots/sign-in.png) |

<p align="center">
  <img src="docs/screenshots/mobile-list.png" alt="Список чатов на телефоне" width="260">
  <img src="docs/screenshots/mobile-chat.png" alt="Переписка на телефоне в тёмной теме" width="260">
</p>

## Как запустить

**Всё в Docker.** Нужен только Docker с Compose v2.

```bash
git clone https://github.com/undndnwnkk/go-vk-messenger.git
cd go-vk-messenger
docker compose up -d --build
```

Открой http://localhost:8088, зарегистрируйся, затем заведи второй аккаунт в приватном окне и начни между ними чат. API доступен на http://localhost:8080. Значения по умолчанию берутся из `backend/.env.example`; порты, учётные данные и мониторинг описаны в разделе [Запуск через Docker](#запуск-через-docker).

**Разработка фронтенда** с hot reload против этого бэкенда (Node.js 22+):

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev                      # http://localhost:5173
```

**Тесты:**

| Что | Команда |
| --- | --- |
| Юнит-, интеграционные и race-тесты бэкенда | `make test`, `make test-race` (интеграционным нужен `TEST_DATABASE_URL`, см. [Quality gate](#quality-gate)) |
| Lint, типы и юнит-тесты фронтенда | `cd frontend && npm run lint && npm run typecheck && npm test` |
| End-to-end и доступность на настоящем стеке | `make e2e` (см. [End-to-end тесты](#end-to-end-тесты)) |

## Возможности

Authentication:

- регистрация;
- логин;
- JWT access tokens;
- `GET /api/v1/me`.

Chats:

- direct chats;
- group chats;
- membership;
- group admins;
- hidden access policy для приватных ресурсов чата.
- персональный mute с сохранением в БД и синхронизацией между подключениями пользователя.

Messages:

- отправка через REST;
- отправка через WebSocket;
- хранение в PostgreSQL;
- cursor pagination для history;
- поиск внутри чата.
- редактирование своих сообщений с отметками `edited` / `edited_at`;
- удаление своих сообщений для всех с отметками `deleted` / `deleted_at`, с сохранением ID и курсоров прочтения.
- ответы на сообщения внутри чата через REST и WebSocket с актуальной цитатой оригинала.
- реакции: like, heart, laugh, wow, sad, angry; добавление и снятие своих реакций.

Realtime:

- WebSocket endpoint;
- несколько подключений одного пользователя;
- realtime `message_created`;
- realtime `message_edited` и `message_deleted`;
- realtime `read_updated`;
- realtime `reactions_updated` и персональное событие `chat_mute_updated`;
- восстановление после reconnect через REST history.

Read status:

- `chat_members.last_read_message_id`;
- `unread_count` в `GET /api/v1/chats`;
- read-position двигается только вперёд.

Protection and lifecycle:

- per-user message rate limit;
- лимит попыток входа по username и адресу клиента;
- slow WebSocket clients удаляются из Hub;
- WebSocket ping находит мёртвые соединения, а по истечении JWT соединение закрывается;
- тело запроса ограничено 1 МиБ, медленные HTTP-соединения закрываются по таймауту;
- если реплика теряла подписку Redis, клиенты переподключаются и перечитывают данные;
- graceful shutdown закрывает WebSocket clients и PostgreSQL pool.

Веб-клиент:

- регистрация и вход, список чатов с превью, счётчиками непрочитанного и поиском;
- личные и групповые чаты, ответы, правка, удаление, реакции, отметки о прочтении;
- оптимистичная отправка со статусами «отправляется», «отправлено», «прочитано» и «не отправлено»; сообщения, написанные без сети, встают в очередь и уходят один раз после переподключения;
- поиск по переписке с подсветкой совпадений, информация о группе с участниками, ролями, mute, добавлением, удалением и выходом;
- светлая и тёмная темы, раскладки для телефона и десктопа, управление с клавиатуры, объявления для скринридеров, Lighthouse Accessibility 100;
- видимое состояние с возможностью повтора для каждого неудачного запроса.

## Архитектура

```mermaid
flowchart LR
  subgraph browser["Browser: React app"]
    ui["Pages and components"]
    cache["TanStack Query cache"]
    outbox["Outbox"]
    rt["RealtimeClient"]
    ui --> cache
    ui --> outbox
    outbox --> rt
    rt --> cache
  end
  subgraph stack["Docker Compose or Kubernetes"]
    web["web: nginx, static bundle, same-origin proxy"]
    app["app: Go HTTP + WebSocket, one or more replicas"]
    pg[("PostgreSQL: source of truth")]
    redis[("Redis: pub/sub fan-out, shared rate limit")]
    migrate["migrate: goose, one-shot"]
  end
  cache -- "REST /api/v1" --> web
  rt -- "WebSocket /api/v1/ws" --> web
  web --> app
  app --> pg
  app <--> redis
  migrate --> pg
```

Браузер работает с одним origin: nginx раздаёт собранный бандл и проксирует `/api/` и WebSocket в Go-приложение, поэтому CORS не нужен, а адрес API не зашит в бандл ([ADR 0010](docs/adr/0010-frontend-container-and-same-origin-proxy.md)). Приложение stateless: любое число реплик работает с общими PostgreSQL и Redis.

Отправка сообщения, в том числе когда соединение рвётся в неудачный момент:

```mermaid
sequenceDiagram
  participant A as Alice's browser
  participant S as app replica
  participant DB as PostgreSQL
  participant R as Redis
  participant B as Bob's browser
  A->>A: queue in outbox with client_message_id
  A->>S: send_message
  S->>DB: INSERT, unique per sender and client_message_id
  S-->>A: message_ack
  S->>R: publish message_created
  R-->>S: every replica receives it
  S-->>B: message_created
  Note over A,S: Ack lost: reconnect and resend<br/>with the same id, the server<br/>returns the saved copy
  Note over DB,B: Bob was offline: after reconnecting<br/>the client refetches chats<br/>and history over REST
```

Слои фронтенда:

- `src/api`: типизированный клиент, сгенерированный из `backend/api/openapi.yaml`, описания запросов, мутации и функции, которые вливают серверные события в кэш.
- `src/realtime`: `RealtimeClient` (сокет, backoff, heartbeat, ack) и `Outbox` (ожидающие, неудачные и повторно отправленные сообщения), оба на чистом TypeScript.
- `src/pages` и `src/components`: экраны и UI на дизайн-токенах из `docs/design`.
- Данные сервера живут только в кэше TanStack Query, неотправленные сообщения только в outbox, открытый чат в URL; см. [ADR 0014](docs/adr/0014-frontend-state-management.md).

Решения записаны в [docs/adr](docs/adr/README.md).

### Бэкенд

Проект сделан как modular monolith. Это не microservices, потому что для MVP достаточно одного deployment unit, меньше operational complexity, а границы controller/service/repository уже есть внутри кода.

PostgreSQL — source of truth. Realtime — только доставка:

```text
INSERT message
↓
message_ack отправителю
↓
message_created online-участникам чата
```

Если broadcast упал после успешного INSERT, сообщение всё равно считается созданным. Клиент может восстановить состояние через REST history.

WebSocket не хранит offline queue. Если Bob offline, пока Alice отправляет сообщение, Bob не получит realtime event. После reconnect Bob вызывает `GET /api/v1/chats/{chatID}/messages` и забирает пропущенные сообщения из PostgreSQL.

Read status хранится через:

```text
chat_members.last_read_message_id
```

а не через таблицу вида:

```text
message_reads(user_id, message_id)
```

Redis Pub/Sub связывает локальные WebSocket Hub нескольких экземпляров приложения. Redis также обеспечивает общий лимит отправки: 10 сообщений на пользователя за скользящие 5 секунд. PostgreSQL остаётся источником данных. Без REDIS_URL работают прежние локальные Hub и limiter для одного экземпляра.

## Redis, Kubernetes и мониторинг

- Redis доставляет между репликами сообщения, изменения/удаления, реакции, read status и личный mute.
- Kubernetes запускает две реплики приложения, PostgreSQL с PVC, Redis и отдельный Job миграций.
- Prometheus собирает HTTP RPS/latency, WebSocket connections, ошибки публикации Redis и метрики Go/process.
- Grafana автоматически получает дашборд **Messenger overview**, Prometheus — три правила алертов.
- /live проверяет процесс; /ready и /health — PostgreSQL и настроенный Redis. Метрики работают на отдельном внутреннем listener.

```bash
docker compose --env-file backend/.env --profile monitoring up -d --build
```

Grafana: http://localhost:3000 (admin / GRAFANA_ADMIN_PASSWORD из backend/.env, демо-пароль messenger-demo). Prometheus: http://localhost:9091. Порты мониторинга привязаны к localhost, Redis не публикует порт на хост.

Настройки: REDIS_URL (пустой локально, redis://redis:6379/0 в Compose), REDIS_PREFIX (messenger), METRICS_ADDR (127.0.0.1:9090 локально; :9090 в контейнерах). Всем репликам нужны одинаковые БД, префикс Redis и JWT secret. При отказе Redis readiness и отправка сообщений возвращают 503; пропущенные Pub/Sub события восстанавливаются через REST: реплика, которая потеряла и восстановила подписку, закрывает свои WebSocket с кодом 1012, чтобы клиенты переподключились и перечитали данные.

[Подробная инструкция](docs/infrastructure.md): запуск в kind, порядок миграций, probes, метрики, smoke test двух реплик и порядок двух PR. Это учебный локальный стенд: PostgreSQL/Redis в одном экземпляре, хранилище мониторинга в Kubernetes временное.

## Структура проекта

```text
backend/                     Go module (go.mod, Dockerfile, .env)
  api/openapi.yaml           OpenAPI 3.1 spec (REST + WebSocket event schemas)
  cmd/app/                   application entrypoint
  cmd/migrate/               migration runner
  internal/config/           environment config loading and validation
  internal/controller/       HTTP and WebSocket handlers
  internal/model/            DTOs and domain models
  internal/realtime/         Client, Hub, WebSocket events
  internal/repository/       PostgreSQL repositories
  internal/service/          business logic
  internal/health/           dependency readiness checks
  internal/observability/    Prometheus registry and HTTP middleware
  migrations/                goose SQL migrations
  tests/infrastructure/      opt-in smoke test against two running replicas
  scripts/                   rate limit burst script
frontend/                    React + TypeScript web client (Vite, Tailwind, TanStack Query)
  src/api/                   generated client, queries, mutations, cache helpers
  src/auth/                  AuthProvider, token storage, route guards
  src/realtime/              WebSocket client, outbox, server event handling
  src/pages/                 /login, /register, /chats, /chats/:id
  src/components/            shared UI: buttons, dialogs, state panels
  e2e/                       Playwright end-to-end and accessibility tests
  nginx/                     nginx config template for the web image
  Dockerfile                 build with Node, serve with unprivileged nginx
deploy/                      Kubernetes manifests and monitoring provisioning
docs/adr/                    architecture decision records
docs/design/                 design handoff and tokens
docs/screenshots/            images used in this README
docker-compose.yml           local stack: db, redis, migrate, app, web
.github/workflows/           backend, frontend and containers workflows
```

Go-команды (`go run`, `go test`, goose) выполняются из `backend/`. Цели `make` запускаются из корня репозитория.

## Требования

- Go версии из [backend/go.mod](backend/go.mod).
- Docker и Docker Compose.
- PostgreSQL для запуска без Docker.
- GNU Make для удобных команд или прямые Go/Docker команды.

Локальный Makefile запускает goose через:

```bash
go run github.com/pressly/goose/v3/cmd/goose@latest
```

Глобально установленный goose не нужен.

## Конфигурация

Создай локальный env файл:

```bash
cp backend/.env.example backend/.env
```

Development defaults:

```env
DB_DRIVER=postgres
DB_USER=postgres
DB_PASSWORD=postgres
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=messenger_db
DB_SSLMODE=disable
MIGRATIONS_DIR=./migrations

HTTP_PORT=8080

JWT_SECRET=dev-secret-change-me
JWT_TTL=12h

CORS_ALLOWED_ORIGINS=http://localhost:5173
TRUSTED_PROXIES=
```

`CORS_ALLOWED_ORIGINS` — список разрешённых browser origins через запятую (`scheme://host[:port]`, точное совпадение). Разрешённые origins получают `Access-Control-Allow-Origin` и ответы на preflight (методы `GET, POST, PUT, PATCH, DELETE`, заголовки `Authorization, Content-Type`); остальные — без CORS-заголовков. Wildcard и пути отклоняются при старте. Credentials mode выключен: API использует заголовок `Authorization`, а не cookies. Пустое значение (по умолчанию) отключает CORS.

`TRUSTED_PROXIES` — список CIDR через запятую. Лимит входа считает попытки по адресу клиента, а заголовку `X-Forwarded-For` сервер верит, только если запрос пришёл из этих сетей. Пустое значение (по умолчанию) отключает заголовок; Compose ставит `172.16.0.0/12`, где Docker размещает контейнер nginx. Если сеть Compose в другом диапазоне, задай переменную в `backend/.env` и передай `--env-file backend/.env`.

Для Docker Compose app container переопределяет `DB_HOST=db`, потому что внутри docker network PostgreSQL доступен по имени service, а не через `localhost`. Для PostgreSQL 18 named volume монтируется в `/var/lib/postgresql`, что соответствует актуальному data root layout официального image PostgreSQL 18+.

Нельзя коммитить реальные production passwords, JWT secrets, access tokens, deployment credentials, dumps, logs и `.env`. `.env` находится в `.gitignore`.

Docker Compose передаёт `backend/.env` в контейнеры. Для подстановки `${VAR}` внутри `docker-compose.yml` (учётные данные БД, порты, пароль Grafana) передавай `--env-file backend/.env`; корневые цели `make docker-*` делают это автоматически.

Startup validation:

- без `JWT_SECRET` приложение падает при старте с понятной ошибкой;
- некорректный `JWT_TTL` ломает startup;
- некорректный `TRUSTED_PROXIES` или `CORS_ALLOWED_ORIGINS` ломает startup;
- недоступный PostgreSQL ломает startup на `Ping`, до обработки запросов.

## Запуск через Docker

```bash
git clone <repository-url>
cd go-vk-messenger
docker compose up -d --build
```

Веб-приложение откроется на http://localhost:8088, API — на http://localhost:8080. Без `backend/.env` используются значения из `backend/.env.example`. Чтобы их поменять, выполни `cp backend/.env.example backend/.env`, отредактируй файл и запускай `docker compose --env-file backend/.env up -d --build` (или `make docker-up`, который подхватывает файл сам).

```bash
curl http://localhost:8080/health
```

Ожидаемый ответ:

```json
{
  "status": "ok"
}
```

Полезные команды:

```bash
make docker-ps
make docker-logs
make docker-down
```

Docker Compose запускает `db`, `redis`, одноразовый `migrate`, `app` и `web`. Приложение ждёт готовности PostgreSQL/Redis и успешных миграций; `web` ждёт `/ready` приложения. `web` — production-сборка фронтенда, которую раздаёт nginx от непривилегированного пользователя. Он проксирует `/api/` и WebSocket `/api/v1/ws` в `app`, поэтому браузер работает с одним origin и CORS не нужен (см. [ADR 0010](docs/adr/0010-frontend-container-and-same-origin-proxy.md)). Порты на хосте настраиваются: `HTTP_PORT` (API, по умолчанию 8080), `WEB_PORT` (веб, 8088) и `DB_PORT` (PostgreSQL, 5432). Фиксированных имён у контейнеров нет, поэтому рядом можно поднять второй стек через `docker compose -p <name> up`. Профиль `monitoring` добавляет Prometheus и Grafana. Нужен только Docker; локальные Go и make не требуются.

Если поменял database credentials, `migrate` service получает те же значения через compose variable substitution. Для уже запущенного окружения миграции можно повторно запустить явно:

```bash
docker compose run --rm migrate
```

## Запуск без Docker

Подними PostgreSQL сам и настрой `backend/.env`. Команды `make` запускаются из корня репозитория:

```bash
make migrate-up
make run
```

Эквивалентные прямые команды:

```bash
cd backend
go run github.com/pressly/goose/v3/cmd/goose@latest -dir ./migrations postgres "user=postgres password=postgres host=127.0.0.1 port=5432 dbname=messenger_db sslmode=disable" up
go run ./cmd/app
```

Local API URL:

```text
http://localhost:8080
```

## Запуск фронтенда

Нужен Node.js 22+. Бэкенд должен разрешать dev-origin: `CORS_ALLOWED_ORIGINS=http://localhost:5173` (уже есть в `backend/.env.example`).

```bash
cd frontend
npm install
cp .env.example .env.local   # VITE_API_URL, по умолчанию http://localhost:8080
npm run dev                  # http://localhost:5173
```

Скрипты: `npm run build`, `npm test` (Vitest + Testing Library + MSW), `npm run lint` (ESLint + проверка Prettier), `npm run typecheck`, `npm run format`. Каждый скрипт сначала заново генерирует `src/api/schema.gen.ts` из `backend/api/openapi.yaml`; файл не коммитится. Дизайн-токены берутся из `docs/design/handoff/tokens.css`. Решения: [ADR 0003](docs/adr/0003-frontend-design-tokens.md), [ADR 0004](docs/adr/0004-frontend-generated-api-client.md), [ADR 0005](docs/adr/0005-frontend-access-token-handling.md), [ADR 0007](docs/adr/0007-frontend-realtime-client.md), [ADR 0009](docs/adr/0009-frontend-message-actions.md).

В чате: правый клик, долгое нажатие или Enter на сообщении открывают ответ, реакции, правку и удаление; ArrowUp в пустом поле ввода редактирует последнее своё сообщение; кнопки поиска и участников в шапке чата открывают поиск по переписке и информацию о группе (участники, mute, добавление, удаление, выход).

У каждого запроса есть состояние ошибки: если первая загрузка не удалась, показывается причина и кнопка повтора; если не удалось фоновое обновление, то, что уже на экране, остаётся, а сверху появляется полоса «Couldn't refresh» с Retry; неудачная подгрузка старой истории предлагает повторить прямо в ленте; ошибки действий (отправка, правка, удаление, реакции, mute, участники) показываются на месте; неожиданное падение показывает страницу восстановления, а падение внутри одного чата не ломает список чатов. Lighthouse Accessibility даёт 100 на всех экранах (вход, регистрация, список чатов, личный и групповой чат, 404; десктоп и мобильный), а проверки axe входят в e2e-набор. Подробнее в [ADR 0013](docs/adr/0013-accessibility-and-error-states.md).

## Миграции

Миграции лежат в [backend/migrations](backend/migrations). Ожидаемый порядок:

```text
users
↓
chats
↓
chat_members
↓
direct_chats
↓
messages
↓
read-status
↓
message-edit-delete
↓
message-replies
↓
message-reactions
↓
chat-mute
```

Команды:

```bash
make migrate-status
make migrate-up
make migrate-down
```

Бинарник приложения не применяет миграции сам. В Docker Compose одноразовый `migrate` service применяет миграции до старта `app`. В production сохраняй тот же порядок: миграции до запуска версии приложения, которой нужна новая схема.

## End-to-end тесты

Playwright гоняет production-сборку в Chromium против настоящего бэкенда в Docker Compose: два пользователя регистрируются и открывают личный чат, сообщение из одного браузера появляется в другом в реальном времени, правка и реакция видны обоим, а сообщения, написанные пока одна из сторон без сети, после переподключения доставляются ровно один раз. Отдельный набор прогоняет axe (WCAG 2.2 A/AA и best practices) на всех экранах, диалогах и меню в светлой и тёмной теме, на ширине телефона и на экранах ошибок.

```bash
cd frontend && npm install && npx playwright install chromium && cd ..
make e2e
```

`make e2e` поднимает изолированный compose-проект `plover-e2e` (веб на 18088, API на 18080, PostgreSQL на 15432; порты меняются через `E2E_WEB_PORT`, `E2E_HTTP_PORT`, `E2E_DB_PORT`), ждёт все healthcheck'и, запускает тесты, при падении печатает логи `app` и `web` и удаляет стек вместе с томами. Чтобы стек жил между прогонами: `make e2e-up`, `make e2e-run` (дополнительные флаги Playwright через `E2E_ARGS`, например `E2E_ARGS="--headed"`) и `make e2e-down`. Против любого запущенного экземпляра: `cd frontend && E2E_BASE_URL=http://localhost:8088 npm run e2e`. Подробности в [ADR 0011](docs/adr/0011-e2e-tests-against-compose.md).

## Makefile

```bash
make run
make test
make test-race
make vet

make migrate-up
make migrate-down
make migrate-status
make migrate-create name=add_some_table

make docker-build
make docker-up
make docker-migrate
make docker-down
make docker-reset
make docker-logs
make docker-ps

make e2e
make e2e-up
make e2e-run
make e2e-down
```

Makefile написан под GNU Make на Linux/macOS. Docker startup не зависит от Makefile; на любой машине с Docker Compose можно использовать `docker compose up -d --build`.

## CI

Три workflow GitHub Actions запускаются на pull request в `main` и на push в `main`, каждый только при изменениях в своих путях. Все сторонние actions закреплены по SHA коммита, у джоб токен только на чтение (кроме публикации), а новый push в pull request отменяет предыдущий запуск. Подробнее в [ADR 0012](docs/adr/0012-ci-pipeline.md).

| Workflow | Когда запускается | Что делает |
| --- | --- | --- |
| [Backend](.github/workflows/backend.yml) | `backend/` | проверки Go ниже, с кэшем модулей и сборки |
| [Frontend](.github/workflows/frontend.yml) | `frontend/`, `openapi.yaml`, дизайн-токены | `npm ci` с кэшем npm, lint, typecheck, юнит-тесты, build |
| [Containers](.github/workflows/containers.yml) | `backend/`, `frontend/`, `docker-compose.yml`, `Makefile` | собирает образы `app`, `migrate` и `web` с кэшем слоёв GitHub Actions, падает на исправимых HIGH/CRITICAL от Trivy, гоняет Playwright-тесты на этих образах (`make e2e`) и на `main` публикует их в GHCR |

Образы: `ghcr.io/undndnwnkk/go-vk-messenger-app`, `-migrate` и `-web` с тегами `sha-<commit>` и `latest`. Раз в неделю Containers запускается без кэша слоёв, чтобы новые исправления уязвимостей в базовых образах всплывали и без коммитов. Если e2e упали, к запуску прикладываются отчёт Playwright и трейсы.

Проверки бэкенда:

- чистый `go mod tidy`;
- `go test ./...`;
- repository integration tests с PostgreSQL и `TEST_DATABASE_URL`;
- `go test -race ./...`;
- `go vet ./...`;
- покрытие тестами (итог выводится на странице summary каждого запуска);
- smoke test двух реплик: доставка между репликами и общий rate limit.

Текущее покрытие: **79,1%** statements (`go test -coverprofile ./...`, с учётом точек входа `cmd/` с 0%). Локально:

```bash
make cover                       # покрытие по пакетам и итог
go tool cover -html=cover.out    # построчный отчёт в браузере
```

Интеграционным пакетам нужны `TEST_DATABASE_URL` и `TEST_REDIS_URL`; без них эти тесты пропускаются и итог ниже.

Проверка общего rate limit: 24 параллельные отправки от одного пользователя, поровну на две реплики, дают ровно **10 × HTTP 201 и 14 × HTTP 429** (лимит 10 сообщений за 5 секунд хранится в Redis). В CI это проверяет `backend/tests/infrastructure`; `backend/scripts/burst.sh` печатает статус каждого запроса — см. [инструкцию по инфраструктуре](docs/infrastructure.md#проверка).

## Quality gate

Перед release (из `backend/`):

```bash
cd backend
go test ./...
go vet ./...
go test -race ./...
```

Race tests требуют cgo и C compiler. Если на Windows видишь:

```text
cgo: C compiler "gcc" not found
```

установи C compiler или полагайся на Linux CI job.

Repository integration tests:

```bash
set TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/messenger_test?sslmode=disable
go test ./internal/repository/...
```

Unix-like shell:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/messenger_test?sslmode=disable go test ./internal/repository/...
```

## REST API

Машиночитаемая спецификация: [backend/api/openapi.yaml](backend/api/openapi.yaml) (OpenAPI 3.1, включая схемы WebSocket-событий). `TestOpenAPICoversRouter` падает, если какой-то маршрут в ней не описан.

Public endpoints:

```text
GET  /health
GET  /live
GET  /ready
POST /api/v1/auth/register
POST /api/v1/auth/login
```

Остальные `/api/v1` endpoints требуют:

```text
Authorization: Bearer <JWT>
```

Endpoint list:

```text
POST /api/v1/auth/register
POST /api/v1/auth/login
GET  /api/v1/me

GET  /api/v1/chats
POST /api/v1/chats/direct
POST /api/v1/chats/group
GET  /api/v1/chats/{chatID}

GET    /api/v1/chats/{chatID}/members
POST   /api/v1/chats/{chatID}/members/{userID}
DELETE /api/v1/chats/{chatID}/members/{userID}

POST /api/v1/chats/{chatID}/messages
GET  /api/v1/chats/{chatID}/messages
GET  /api/v1/chats/{chatID}/messages/search?q=hello
PATCH  /api/v1/chats/{chatID}/messages/{messageID}
DELETE /api/v1/chats/{chatID}/messages/{messageID}
PUT    /api/v1/chats/{chatID}/messages/{messageID}/reactions/{reaction}
DELETE /api/v1/chats/{chatID}/messages/{messageID}/reactions/{reaction}

POST /api/v1/chats/{chatID}/read
PATCH /api/v1/chats/{chatID}/mute

GET /api/v1/ws
```

### Register

```json
{
  "username": "alice",
  "password": "password123"
}
```

Response:

```json
{
  "access_token": "<jwt>",
  "token_type": "Bearer"
}
```

### Login

```json
{
  "username": "alice",
  "password": "password123"
}
```

Response:

```json
{
  "access_token": "<jwt>",
  "token_type": "Bearer"
}
```

Десять неудачных попыток для одного username с одного адреса или сто со всех адресов вместе дают `429 too_many_login_attempts`, пока с момента этих попыток не пройдёт 15 минут. Успешный вход сбрасывает счётчик. См. [ADR 0019](docs/adr/0019-login-attempt-limits.md).

### Current user

```http
GET /api/v1/me
Authorization: Bearer <JWT>
```

```json
{
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "username": "alice",
  "created_at": "2026-09-24T10:00:00Z"
}
```

### List chats

```http
GET /api/v1/chats
Authorization: Bearer <JWT>
```

```json
[
  {
    "id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "type": "direct",
    "title": null,
    "created_by": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "created_at": "2026-09-24T10:00:00Z",
    "last_read_message_id": 123,
    "unread_count": 2,
    "muted": false,
    "mute_version": 0,
    "peer": { "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "username": "bob" },
    "last_message": {
      "id": 125,
      "sender_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      "sender_username": "bob",
      "content": "See you tomorrow",
      "deleted": false,
      "created_at": "2026-09-24T10:05:00Z"
    }
  }
]
```

Чаты отсортированы по последней активности (время последнего сообщения, а для чатов без сообщений — время создания), новые сверху. `peer` — собеседник в личном чате, у групп поля нет. `last_message` — последнее сообщение, включая удалённые (`deleted: true`, пустой `content`); поля нет, если сообщений ещё не было. `GET /api/v1/chats/{chatID}` возвращает те же `peer` и `last_message`.

### Search users

```http
GET /api/v1/users/search?q=al&limit=20
Authorization: Bearer <JWT>
```

```json
[
  { "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "username": "alice" }
]
```

`q` — префикс username (обрезаются пробелы и ведущий `@`, приводится к нижнему регистру; `%` и `_` ищутся буквально). Без `q` возвращаются контакты: пользователи, с которыми есть хотя бы один общий чат. Сам пользователь в выдачу не попадает. `limit` по умолчанию 20, максимум 50; `limit < 1` даёт `400 invalid_limit`.

### Direct chat

```json
{
  "user2_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
}
```

Повторное создание direct chat в обратном порядке возвращает тот же чат.

### Group chat

```json
{
  "title": "Backend team",
  "user_ids": [
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
  ]
}
```

### Участники

`DELETE /api/v1/chats/{chatID}/members/{userID}` со своим ID — выход из группы; это может любой участник. Если уходит последний администратор, администратором становится участник, вступивший раньше всех. Владельца группы (`created_by`) другие удалить не могут (`403 cannot_remove_owner`).

`GET /api/v1/chats/{chatID}/members` возвращает участников в порядке вступления. Кроме `chat_id`, `user_id`, `role`, `joined_at` и `last_read_message_id` каждый элемент содержит `username`, чтобы клиент мог подписывать сообщения в группах и отметки прочтения без дополнительных запросов.

### Send message

```json
{
  "content": "hello bob"
}
```

Response:

```json
{
  "id": 123,
  "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "content": "hello bob",
  "created_at": "2026-09-24T10:00:00Z",
  "edited": false,
  "edited_at": null,
  "deleted": false,
  "deleted_at": null,
  "reply_to_message_id": null,
  "reply_to": null,
  "reactions_version": 0,
  "reactions": []
}
```

После сохранения online-участники чата получают `message_created`.

Все объекты сообщений в REST и WebSocket также содержат `edited`, `edited_at`, `deleted`, `deleted_at`. Для нового сообщения флаги равны `false`, даты — `null`.

### Ответ на сообщение (Reply)

Для ответа используй существующий endpoint отправки с необязательным полем `reply_to_message_id`:

```http
POST /api/v1/chats/{chatID}/messages
Authorization: Bearer <JWT>
Content-Type: application/json

{"content":"Да, договорились","reply_to_message_id":123}
```

Через WebSocket:

```json
{
  "type": "send_message",
  "data": {
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "content": "Да, договорились",
    "reply_to_message_id": 123
  }
}
```

REST возвращает `201`, WebSocket — `message_ack`; участники получают обычный `message_created`. Во всех объектах сообщений, включая историю, поиск и события, добавлены два поля. Для ответа они выглядят так:

```json
{
  "reply_to_message_id": 123,
  "reply_to": {
    "id": 123,
    "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "content": "Встретимся завтра?",
    "edited": false,
    "edited_at": null,
    "deleted": false,
    "deleted_at": null
  }
}
```

Если не передавать `reply_to_message_id` или указать `null`, сообщение будет обычным: оба поля ответа равны `null`. Оригинал должен существовать, быть неудалённым и относиться к тому же чату. Можно отвечать на свои и чужие сообщения, в том числе на ответы. Текст ответа обязателен; действуют обычные ограничения на длину и частоту отправки. Ответ учитывается как новое непрочитанное сообщение для других участников. Редактирование ответа меняет только текст, но не ссылку на оригинал.

`reply_to` содержит актуальную цитату на один уровень, без рекурсивной цепочки. Она доступна даже тогда, когда оригинал не попал на текущую страницу истории. После правки оригинала последующие загрузки возвращают исправленную цитату. После удаления оригинала ответы сохраняются, а у цитаты текст пустой и `deleted: true`. Новый ответ на удалённый оригинал запрещён (`404 message_not_found`). Поиск ищет по собственному тексту ответа, а не по цитате.

Неположительный ID даёт `400 invalid_message_id`, неверный JSON-тип или дробное число — `400 invalid_request` (WebSocket: `invalid_payload`). Несуществующий оригинал или сообщение другого чата — `404 message_not_found`; отсутствие доступа к чату — `404 chat_not_found`. При ошибке сообщение не создаётся, ack и рассылки нет.

При `message_edited` / `message_deleted` клиент обновляет цитаты, чей `reply_to_message_id` совпадает с ID изменённого сообщения. Сервер рассылает событие оригинала, без отдельного события для каждого ответа. После reconnect нужно перезагрузить соответствующие страницы истории; старый текст удалённого оригинала в цитатах сохранять нельзя.

Нужна миграция `20261007000200_add_message_replies.sql`: примените `make migrate-up` или пересоберите Docker-образы и запустите миграции командами из раздела ниже. Миграция добавляет ссылку на оригинал и ограничение БД, запрещающее ссылки между чатами. У существующих сообщений ссылка изначально `NULL`. Откат сохраняет сообщения, но удаляет связи ответов.

### Редактирование сообщения

```http
PATCH /api/v1/chats/{chatID}/messages/123
Authorization: Bearer <JWT>
Content-Type: application/json

{"content":"Привет, исправленный текст"}
```

Ответ: `200 OK` с обновлённым сообщением:

```json
{
  "id": 123,
  "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "content": "Привет, исправленный текст",
  "created_at": "2026-09-24T10:00:00Z",
  "edited": true,
  "edited_at": "2026-10-07T10:00:00Z",
  "deleted": false,
  "deleted_at": null,
  "reply_to_message_id": null,
  "reply_to": null,
  "reactions_version": 0,
  "reactions": []
}
```

Редактировать сообщение может только автор, который по-прежнему состоит в чате. Администратор группы не может редактировать чужие сообщения. Текст не должен состоять только из пробелов; максимум — 4000 Unicode-символов. Каждое успешное редактирование обновляет `edited_at`, даже если текст совпадает с прежним. ID, автор и `created_at` не меняются, счётчик непрочитанных не увеличивается. История и поиск возвращают актуальный текст.

### Удаление сообщения

```http
DELETE /api/v1/chats/{chatID}/messages/123
Authorization: Bearer <JWT>
```

Ответ: `200 OK` с объектом сообщения, у которого `content: ""`, `deleted: true`, `deleted_at` — время удаления. Отметки предыдущего редактирования сохраняются. Удаление доступно только автору — участнику чата и применяется для всех.

Текст очищается в БД, но запись с исходными ID, автором и датой создания сохраняется. История возвращает её как заглушку для отображения «Сообщение удалено». Поиск и счётчик непрочитанных не учитывают удалённые сообщения. Курсор прочтения не сбрасывается; его можно продвинуть до ID удалённого сообщения.

Ошибки обоих endpoints: `400 invalid_message_id` для некорректного или неположительного ID; `404 chat_not_found` для постороннего или исключённого участника; `404 message_not_found` для отсутствующего, удалённого или относящегося к другому чату сообщения; `403 forbidden` для чужого сообщения. Повторное удаление и редактирование после удаления возвращают `404 message_not_found`.

Для обновления существующей Docker-установки сначала пересоберите образы и примените миграцию `20261007000100_add_message_edit_delete.sql`:

```bash
docker compose build migrate app
docker compose run --rm migrate
docker compose up -d app
```

Без Docker: `make migrate-up` перед запуском новой версии. Миграция добавляет `edited_at` и `deleted_at`; у существующих сообщений обе даты изначально `NULL`. Откат заменяет удалённый текст на `[deleted]`, сохраняя ID и курсоры; исходный текст восстановить нельзя.

### Реакции

Код реакции указывается в URL, тело запроса не требуется:

| Код | Отображение |
| --- | --- |
| `like` | 👍 |
| `heart` | ❤️ |
| `laugh` | 😂 |
| `wow` | 😮 |
| `sad` | 😢 |
| `angry` | 😡 |

```http
PUT /api/v1/chats/{chatID}/messages/123/reactions/like
Authorization: Bearer <JWT>
```

Для снятия своей реакции — `DELETE` на тот же URL. Оба запроса возвращают `200 OK` с полным текущим состоянием:

```json
{
  "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "message_id": 123,
  "reactions_version": 1,
  "reactions": [
    {"reaction":"like","count":1,"user_ids":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]}
  ]
}
```

Участник чата может реагировать на свои и чужие неудалённые сообщения. Можно поставить несколько разных реакций, но каждую — только один раз. Повторные PUT/DELETE идемпотентны: если состояние не изменилось, счётчик и версия не меняются, рассылки нет. Пользователь определяется по JWT, чужие реакции снять нельзя. После исключения участник не может менять реакции, но ранее поставленные реакции сохраняются.

Все объекты сообщений в истории, поиске и WebSocket содержат `reactions` (пустой массив при отсутствии реакций) и `reactions_version`. В каждой группе есть код, количество и ID пользователей. Редактирование сохраняет реакции, удаление сообщения очищает их. Реакции не влияют на прочитанность и счётчик непрочитанных.

Ошибки: `400 invalid_reaction`, `400 invalid_message_id`; для постороннего — `404 chat_not_found`; для отсутствующего, удалённого или принадлежащего другому чату сообщения — `404 message_not_found`. Изменения выполняются через REST, события доставляются через WebSocket.

### Mute чата

```http
PATCH /api/v1/chats/{chatID}/mute
Authorization: Bearer <JWT>
Content-Type: application/json

{"muted":true}
```

Чтобы включить уведомления обратно, передай `{"muted":false}`. Поле обязательно; отсутствие, `null` или неверный тип дают `400 invalid_request`. Ответ (`200 OK`):

```json
{
  "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "muted": true,
  "mute_version": 1
}
```

Mute — личная настройка участника, сохраняемая в `chat_members`; работает для личных и групповых чатов. Права администратора не нужны. Менять можно только свою настройку. Посторонний получает `404 chat_not_found`. Список чатов, `GET /api/v1/chats/{chatID}` и повторное открытие существующего direct chat возвращают `muted` и `mute_version` текущего пользователя. Чужие настройки не выдаются в списке участников.

Backend хранит флаг, а клиент использует его для отключения звука и всплывающих уведомлений. Доставка WebSocket-сообщений, реакций, статусов прочтения, история и счётчики непрочитанных продолжают работать. Отдельного push-сервиса в проекте нет. Новое участие в чате начинается с `muted: false`, `mute_version: 0`; после удаления и повторного добавления участника настройка сбрасывается. Повтор того же состояния не создаёт событие.

Для этих функций нужны миграции `20261007000300_add_message_reactions.sql` и `20261007000400_add_chat_mute.sql`. Применить до запуска новой версии:

```bash
docker compose build migrate app
docker compose run --rm migrate
docker compose up -d app
```

Без Docker: `make migrate-up`. У существующих сообщений реакции изначально отсутствуют, у участников mute выключен. Откат удаляет реакции и настройки mute, сохраняя сообщения и участников.

### History

```http
GET /api/v1/chats/{chatID}/messages?limit=50
GET /api/v1/chats/{chatID}/messages?limit=50&before_id=120
```

Response:

```json
{
  "messages": [
    {
      "id": 123,
      "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "content": "hello bob",
      "created_at": "2026-09-24T10:00:00Z",
      "edited": false,
      "edited_at": null,
      "deleted": false,
      "deleted_at": null,
      "reply_to_message_id": null,
      "reply_to": null,
      "reactions_version": 0,
      "reactions": []
    }
  ],
  "next_cursor": 120
}
```

### Search

```http
GET /api/v1/chats/{chatID}/messages/search?q=hello
```

Search case-insensitive и ограничен текущим чатом.

### Mark read

```json
{
  "message_id": 123
}
```

Response:

```json
{
  "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  "user_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  "last_read_message_id": 123
}
```

Read position двигается только вперёд.

## Error format

```json
{
  "error": {
    "code": "chat_not_found",
    "message": "chat not found"
  }
}
```

Важные codes:

```text
invalid_credentials
invalid_request
request_too_large
invalid_id
invalid_text
chat_not_found
message_not_found
forbidden
rate_limited
too_many_login_attempts
internal_error
```

## WebSocket API

Endpoint:

```text
GET /api/v1/ws
```

JWT обязателен. Браузер не умеет ставить заголовки на WebSocket, поэтому передаёт токен как subprotocol рядом с прикладным subprotocol `messenger.v1`:

```js
const ws = new WebSocket("ws://localhost:8080/api/v1/ws", ["messenger.v1", "bearer." + accessToken]);
// ws.protocol === "messenger.v1"; токен сервер обратно не отправляет
```

Остальные клиенты (Postman, CLI, тесты) могут по-прежнему использовать заголовок:

```text
Authorization: Bearer <JWT>
```

Если заголовок есть, используется он; невалидный заголовок отклоняется без fallback на subprotocol. `bearer.<JWT>` без `messenger.v1` возвращает 400. Cross-origin handshake принимается только с origins из `CORS_ALLOWED_ORIGINS` (иначе 403); same-host handshake принимается всегда. Соединение живёт не дольше токена: когда JWT истекает, сервер закрывает его с кодом 1008. См. [ADR 0002](docs/adr/0002-websocket-auth-via-subprotocol.md).

Local URL:

```text
ws://localhost:8080/api/v1/ws
```

HTTPS deployment:

```text
wss://<your-domain>/api/v1/ws
```

### ping

Client:

```json
{
  "type": "ping"
}
```

Server:

```json
{
  "type": "pong"
}
```

### send_message

Client:

```json
{
  "type": "send_message",
  "data": {
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "content": "hello",
    "client_message_id": "6f1c2a8e-3b7d-4c55-9e0a-1d2f3a4b5c6d"
  }
}
```

Sender всегда берётся из JWT. `sender_id` из payload игнорируется.

`client_message_id` необязателен (от 1 до 64 латинских букв, цифр, `-` или `_`) и возвращается в `message_ack` и в `error` для этой отправки. Это ключ идемпотентности: повторная отправка с тем же ID возвращает сообщение, сохранённое в первый раз, не создаёт копию и не расходует лимит частоты. Поэтому клиент может безопасно повторить отправку, если связь оборвалась до ack. Повтор ID в другом чате даёт `client_message_id_conflict`. Отправитель, которого уже нет в чате, получает `chat_not_found` даже для сохранённого ID. `POST /chats/{chatID}/messages` принимает то же поле.

### message_ack

Отправляется только WebSocket-клиенту отправителя после сохранения сообщения.

```json
{
  "type": "message_ack",
  "data": {
    "id": 123,
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "content": "hello",
    "created_at": "2026-09-24T10:00:00Z",
    "edited": false,
    "edited_at": null,
    "deleted": false,
    "deleted_at": null,
    "reply_to_message_id": null,
    "reply_to": null,
    "reactions_version": 0,
    "reactions": []
  }
}
```

### message_created

Рассылается online-участникам чата после успешного INSERT.

### message_edited / message_deleted

Редактирование и удаление выполняются через REST (`PATCH` / `DELETE`). WebSocket-команд для этих операций нет. После успешного сохранения все online-участники чата, включая все подключения автора, получают событие с полным обновлённым объектом сообщения:

```json
{
  "type": "message_edited",
  "data": {
    "id": 123,
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "sender_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "content": "Привет, исправленный текст",
    "created_at": "2026-09-24T10:00:00Z",
    "edited": true,
    "edited_at": "2026-10-07T10:00:00Z",
    "deleted": false,
    "deleted_at": null,
    "reply_to_message_id": null,
    "reply_to": null,
    "reactions_version": 0,
    "reactions": []
  }
}
```

При удалении тип — `message_deleted`, `data.content` — пустая строка, `data.deleted` — `true`, `data.deleted_at` — время удаления. Клиент заменяет сообщение по ID, скрывает удалённый текст и обновляет счётчики чатов. При одновременных запросах события могут прийти не по порядку: удаление окончательно, последующие события редактирования такого ID нужно игнорировать; среди редактирований выбирать самое новое по `edited_at`.

Ошибка рассылки не отменяет сохранённое изменение. Офлайн-очереди событий нет: после reconnect нужно перезагрузить страницы истории с закешированными сообщениями. Загрузки только новых ID недостаточно для получения пропущенных правок и удалений.

### reactions_updated

После реального изменения реакций все online-участники, включая все подключения автора действия, получают:

```json
{
  "type": "reactions_updated",
  "data": {
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "message_id": 123,
    "reactions_version": 1,
    "reactions": [
      {"reaction":"like","count":1,"user_ids":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]}
    ]
  }
}
```

Клиент заменяет список реакций по ID сообщения. Если ответы или события пришли не по порядку, сохраняй состояние с большей `reactions_version`, в том числе при получении реакций внутри других событий сообщения. Удаление окончательно: поздние реакции удалённого сообщения игнорируются. Ошибка рассылки не отменяет сохранение; после reconnect актуальные реакции доступны через историю.

### chat_mute_updated

Событие получают только подключения пользователя, изменившего настройку, включая его текущее устройство:

```json
{
  "type": "chat_mute_updated",
  "data": {
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "muted": true,
    "mute_version": 1
  }
}
```

`mute_version` позволяет игнорировать запоздавшие изменения в рамках текущего участия в чате. После reconnect или повторного вступления загрузи настройки из списка чатов. Другие участники не получают событие о твоём mute.

### read_updated

Рассылается другим online-участникам чата, когда read position реально продвинулся.

```json
{
  "type": "read_updated",
  "data": {
    "chat_id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "user_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "last_read_message_id": 123
  }
}
```

### error

```json
{
  "type": "error",
  "error": {
    "code": "rate_limited",
    "message": "too many messages"
  }
}
```

Malformed JSON и unsupported event type не закрывают connection. Сервер отправляет error event и продолжает читать. Ошибка для `send_message` с `client_message_id` содержит его в поле верхнего уровня `client_message_id`.

## Manual smoke checklist

Используй Alice, Bob и Carol.

- Register Alice/Bob.
- Login Alice/Bob.
- `GET /api/v1/me`.
- Invalid login возвращает `invalid_credentials`.
- Alice создаёт direct chat с Bob.
- Bob создаёт direct chat с Alice, возвращается тот же chat.
- Alice создаёт group с Bob.
- Alice admin, Bob member.
- Alice может add/remove Carol.
- Bob не может выполнять admin mutations.
- Alice отправляет REST message, Bob получает `message_created`.
- Alice/Bob ставят одинаковую реакцию: счётчик 2; повторный PUT не меняет счётчик или версию.
- Alice снимает свою реакцию, реакция Bob остаётся; участники получают `reactions_updated`, посторонние — нет.
- Удалённое сообщение не принимает реакции, история и поиск показывают актуальный список.
- Bob включает mute: событие получают только его подключения; сообщения по-прежнему доставляются, непрочитанные считаются.
- После reconnect mute сохраняется; `muted: false` выключает его. Посторонний не может менять настройки или реакции.
- Alice отправляет WebSocket `send_message`, Alice получает `message_ack`, Bob получает `message_created`.
- Bob отвечает на сообщение Alice через REST и WebSocket: ответ/ack и `message_created` содержат `reply_to_message_id` и цитату оригинала.
- Страница истории с ответом содержит цитату, даже если оригинала на этой странице нет.
- После правки/удаления оригинала повторная загрузка показывает обновлённую/пустую цитату; собственный текст ответа сохраняется.
- Ответ на отсутствующее, удалённое или принадлежащее другому чату сообщение отклоняется.
- Без `reply_to_message_id` или с `null` обычная отправка работает как прежде.
- Alice редактирует своё сообщение через `PATCH`: `200`, `edited = true`, участники получают `message_edited`.
- Bob не может изменить или удалить сообщение Alice (`403 forbidden`), Carol вне чата получает `404 chat_not_found`.
- История и поиск показывают исправленный текст; поиск по старому тексту больше не находит сообщение.
- Alice удаляет сообщение через `DELETE`: `200`, участники получают `message_deleted`, в истории остаётся пустая заглушка.
- Удалённое сообщение исчезает из поиска и счётчика непрочитанных; курсор прочтения сохраняется.
- Повторное удаление или редактирование удалённого сообщения возвращает `404 message_not_found`.
- После reconnect перезагрузка соответствующих страниц истории показывает правки и удаления.
- History работает с `limit`, `before_id`, `next_cursor`.
- Search `q=hello` не возвращает сообщения другого чата.
- Offline Bob не получает realtime, после reconnect забирает пропущенное через REST history.
- Unread count уменьшается после mark read.
- Alice получает `read_updated`, когда Bob marks read.
- Carol outsider не может читать, искать, отправлять, mark read или получать members чужого чата.
- Rate limit возвращает REST `429 rate_limited` и WebSocket `error / rate_limited`.
- Graceful shutdown закрывает WebSocket clients и PostgreSQL pool без panic.

Не логируй passwords, JWT, Authorization headers и secrets.

## Postman collection

REST smoke collection:

[docs/postman/go-vk-messenger.postman_collection.json](docs/postman/go-vk-messenger.postman_collection.json)

Suggested variables:

```text
base_url=http://localhost:8080
alice_token=
bob_token=
carol_username=carol
carol_token=
alice_id=
bob_id=
carol_id=
chat_id=
group_chat_id=
group_message_id=
message_id=
```

В коллекции есть создание direct chat, создание group chat, обычный message flow и папка `Rate Limit`. Папку `Rate Limit` запускай через Collection Runner без задержек между запросами; перед повторным запуском подожди минимум 5 секунд.

Папка `Reactions and Mute` проверяет добавление, повтор и снятие реакции, включение и выключение mute. Сначала выполни запросы авторизации, создания direct chat и отправки сообщения; `message_id` должен указывать на неудалённое сообщение из `chat_id`.

WebSocket удобнее проверить двумя WebSocket tabs в Postman: Alice и Bob.

## Deployment notes

Конфиг должен приходить только через environment variables. Не кладите `.env` и secrets внутрь image.

Deployment flow:

```text
provision PostgreSQL
↓
set production environment variables
↓
run migrations через one-shot job/container
↓
deploy/start app
↓
check /health
↓
run REST and WebSocket smoke tests
```

Для HTTPS deployment обязательно проверить WebSocket через `wss://`.

## Лицензия

[MIT](LICENSE)
