import { ApiError } from "../api/errors";
import type { Message, SendMessageInput, WsClientEvent, WsServerEvent } from "../api/types";

export const PROTOCOL = "messenger.v1";
export const CONNECTION_LOST = "connection_lost";
export const NOT_CONNECTED = "not_connected";

export type ConnectionStatus = "stopped" | "connecting" | "open" | "reconnecting";

export interface SocketHandlers {
  onOpen: () => void;
  onMessage: (data: unknown) => void;
  onClose: () => void;
}

export interface Socket {
  send: (data: string) => void;
  close: () => void;
}

export type SocketFactory = (url: string, protocols: string[], handlers: SocketHandlers) => Socket;

export interface BackoffOptions {
  baseMs: number;
  maxMs: number;
}

export interface RealtimeClientOptions {
  url: string;
  getToken: () => string | null;
  createSocket?: SocketFactory;
  random?: () => number;
  backoff?: BackoffOptions;
  pingIntervalMs?: number;
  pongTimeoutMs?: number;
}

export interface OpenInfo {
  reconnected: boolean;
}

interface PendingAck {
  clientMessageId: string | null;
  resolve: (message: Message) => void;
  reject: (error: ApiError) => void;
}

type ServerEventType = WsServerEvent["type"];

const serverEventTypes = new Set<string>([
  "pong",
  "error",
  "message_ack",
  "message_created",
  "message_edited",
  "message_deleted",
  "read_updated",
  "reactions_updated",
  "chat_mute_updated",
] satisfies ServerEventType[]);

export const browserSocketFactory: SocketFactory = (url, protocols, handlers) => {
  const socket = new WebSocket(url, protocols);
  socket.addEventListener("open", handlers.onOpen);
  socket.addEventListener("message", (event) => {
    handlers.onMessage(event.data);
  });
  socket.addEventListener("close", handlers.onClose);
  return {
    send: (data) => {
      socket.send(data);
    },
    close: () => {
      socket.close(1000, "client closed");
    },
  };
};

export function parseServerEvent(data: unknown): WsServerEvent | null {
  if (typeof data !== "string") {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("type" in parsed)) {
    return null;
  }
  const { type } = parsed;
  if (typeof type !== "string" || !serverEventTypes.has(type)) {
    return null;
  }
  if (type !== "pong" && !("data" in parsed) && !("error" in parsed)) {
    return null;
  }
  return parsed as WsServerEvent;
}

export function reconnectDelay(attempt: number, backoff: BackoffOptions, random: number): number {
  const ceiling = Math.min(backoff.maxMs, backoff.baseMs * 2 ** attempt);
  return ceiling / 2 + (random * ceiling) / 2;
}

function connectionError(code: string, message: string): ApiError {
  return new ApiError(0, code, message);
}

export class RealtimeClient {
  private readonly url: string;
  private readonly getToken: () => string | null;
  private readonly createSocket: SocketFactory;
  private readonly random: () => number;
  private readonly backoff: BackoffOptions;
  private readonly pingIntervalMs: number;
  private readonly pongTimeoutMs: number;

  private socket: Socket | null = null;
  private status: ConnectionStatus = "stopped";
  private attempt = 0;
  private hasConnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private awaitingAck: PendingAck[] = [];

  private readonly eventListeners = new Set<(event: WsServerEvent) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly openListeners = new Set<(info: OpenInfo) => void>();
  private readonly refusedListeners = new Set<() => void>();

  constructor(options: RealtimeClientOptions) {
    this.url = options.url;
    this.getToken = options.getToken;
    this.createSocket = options.createSocket ?? browserSocketFactory;
    this.random = options.random ?? Math.random;
    this.backoff = options.backoff ?? { baseMs: 1000, maxMs: 30_000 };
    this.pingIntervalMs = options.pingIntervalMs ?? 25_000;
    this.pongTimeoutMs = options.pongTimeoutMs ?? 10_000;
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  start(): void {
    if (this.status !== "stopped") {
      return;
    }
    this.connect();
  }

  stop(): void {
    this.setStatus("stopped");
    this.clearReconnectTimer();
    this.stopHeartbeat();
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.failAwaitingAcks();
  }

  reconnectNow(): void {
    if (this.status !== "reconnecting") {
      return;
    }
    this.clearReconnectTimer();
    this.attempt = 0;
    this.connect();
  }

  dropConnection(): void {
    const socket = this.socket;
    if (socket === null) {
      return;
    }
    socket.close();
    this.handleClose();
  }

  onEvent(listener: (event: WsServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onOpen(listener: (info: OpenInfo) => void): () => void {
    this.openListeners.add(listener);
    return () => this.openListeners.delete(listener);
  }

  onRefused(listener: () => void): () => void {
    this.refusedListeners.add(listener);
    return () => this.refusedListeners.delete(listener);
  }

  sendMessage(input: SendMessageInput): Promise<Message> {
    if (this.status !== "open" || this.socket === null) {
      return Promise.reject(connectionError(NOT_CONNECTED, "Not connected"));
    }
    const frame: WsClientEvent = { type: "send_message", data: input };
    return new Promise<Message>((resolve, reject) => {
      this.awaitingAck.push({ clientMessageId: input.client_message_id ?? null, resolve, reject });
      this.write(frame);
    });
  }

  private connect(): void {
    this.reconnectTimer = null;
    const token = this.getToken();
    if (token === null) {
      this.stop();
      return;
    }
    this.setStatus(this.hasConnected || this.attempt > 0 ? "reconnecting" : "connecting");
    let socket: Socket | null = null;
    let opened = false;
    const handlers: SocketHandlers = {
      onOpen: () => {
        if (socket !== null && socket === this.socket) {
          opened = true;
          this.handleOpen();
        }
      },
      onMessage: (data) => {
        if (socket !== null && socket === this.socket) {
          this.handleMessage(data);
        }
      },
      onClose: () => {
        if (socket !== null && socket === this.socket) {
          this.handleClose();
          if (!opened) {
            this.notifyRefused();
          }
        }
      },
    };
    try {
      socket = this.createSocket(this.url, [PROTOCOL, `bearer.${token}`], handlers);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
  }

  private handleOpen(): void {
    const reconnected = this.hasConnected;
    this.hasConnected = true;
    this.attempt = 0;
    this.setStatus("open");
    this.startHeartbeat();
    for (const listener of this.openListeners) {
      listener({ reconnected });
    }
  }

  private handleMessage(data: unknown): void {
    this.clearPongTimer();
    const event = parseServerEvent(data);
    if (event === null) {
      return;
    }
    if (event.type === "pong") {
      return;
    }
    if (event.type === "message_ack") {
      const { client_message_id: clientMessageId, ...message } = event.data;
      this.takeAwaitingAck(clientMessageId)?.resolve(message);
    } else if (event.type === "error") {
      this.takeAwaitingAck(event.client_message_id)?.reject(
        connectionError(event.error.code, event.error.message),
      );
    }
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }

  private takeAwaitingAck(clientMessageId: string | undefined): PendingAck | undefined {
    const index = this.awaitingAck.findIndex((entry) =>
      clientMessageId === undefined
        ? entry.clientMessageId === null
        : entry.clientMessageId === clientMessageId,
    );
    return index === -1 ? undefined : this.awaitingAck.splice(index, 1)[0];
  }

  private handleClose(): void {
    this.socket = null;
    this.stopHeartbeat();
    this.failAwaitingAcks();
    if (this.status === "stopped") {
      return;
    }
    this.scheduleReconnect();
  }

  private notifyRefused(): void {
    for (const listener of this.refusedListeners) {
      listener();
    }
  }

  private scheduleReconnect(): void {
    this.setStatus("reconnecting");
    const delay = reconnectDelay(this.attempt, this.backoff, this.random());
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private write(frame: WsClientEvent): void {
    try {
      this.socket?.send(JSON.stringify(frame));
    } catch {
      this.dropConnection();
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this.write({ type: "ping" });
      this.pongTimer ??= setTimeout(() => {
        this.pongTimer = null;
        this.dropConnection();
      }, this.pongTimeoutMs);
    }, this.pingIntervalMs);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.clearPongTimer();
  }

  private clearPongTimer(): void {
    if (this.pongTimer !== null) {
      clearTimeout(this.pongTimer);
      this.pongTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private failAwaitingAcks(): void {
    const pending = this.awaitingAck;
    this.awaitingAck = [];
    for (const entry of pending) {
      entry.reject(connectionError(CONNECTION_LOST, "Connection lost before the server replied"));
    }
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) {
      return;
    }
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }
}
