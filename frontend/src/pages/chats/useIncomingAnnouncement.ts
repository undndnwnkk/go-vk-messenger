import { useEffect, useState } from "react";

import { useRealtime } from "../../realtime/useRealtime";

export function useIncomingAnnouncement(
  chatId: string,
  currentUserId: string,
  nameOf: (userId: string) => string,
): string {
  const { onEvent } = useRealtime();
  const [announcement, setAnnouncement] = useState("");

  useEffect(
    () =>
      onEvent((event) => {
        if (
          event.type === "message_created" &&
          event.data.chat_id === chatId &&
          event.data.sender_id !== currentUserId
        ) {
          setAnnouncement(
            `New message from ${nameOf(event.data.sender_id)}: ${event.data.content}`,
          );
        }
      }),
    [onEvent, chatId, currentUserId, nameOf],
  );

  return announcement;
}
