import type { components } from "./schema.gen";

type Schemas = components["schemas"];

export type User = Schemas["User"];
export type Chat = Schemas["Chat"];
export type Message = Schemas["Message"];
export type MessagePage = Schemas["MessagePage"];
export type Credentials = Schemas["Credentials"];
export type TokenResponse = Schemas["TokenResponse"];
export type ErrorResponse = Schemas["Error"];
export type UserSummary = Schemas["UserSummary"];
export type ChatLastMessage = Schemas["ChatLastMessage"];
export type ChatMuteState = Schemas["ChatMuteState"];
export type ChatMember = Schemas["ChatMember"];
export type ChatReadState = Schemas["ChatReadState"];
export type MessageReactions = Schemas["MessageReactions"];
export type ReactionType = Schemas["ReactionType"];
export type WsClientEvent = Schemas["WsClientEvent"];
export type WsServerEvent = Schemas["WsServerEvent"];
export type SendMessageInput = Schemas["WsSendMessage"]["data"];
