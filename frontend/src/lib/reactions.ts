import type { ReactionType } from "../api/types";

export const reactionOrder: readonly ReactionType[] = [
  "like",
  "heart",
  "laugh",
  "wow",
  "sad",
  "angry",
];

export const reactionEmoji: Record<ReactionType, string> = {
  like: "👍",
  heart: "❤️",
  laugh: "😂",
  wow: "😮",
  sad: "😢",
  angry: "😠",
};
