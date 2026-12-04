import { useState } from "react";
import { useNavigate } from "react-router";

import { errorMessage } from "../../api/errors";
import { useLeaveGroup, useRemoveMember, useSetChatMute } from "../../api/mutations";
import type { Chat, ChatMember } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { MenuButton } from "../../components/MenuButton";
import { chatTitle } from "../../lib/chat";
import { AddMembersDialog } from "./AddMembersDialog";

const createdFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

interface GroupInfoPanelProps {
  chat: Chat;
  members: ChatMember[] | undefined;
  membersError: unknown;
  currentUserId: string;
  onClose: () => void;
}

function roleLabel(chat: Chat, member: ChatMember): "Owner" | "Admin" | null {
  if (member.user_id === chat.created_by) {
    return "Owner";
  }
  return member.role === "admin" ? "Admin" : null;
}

export function GroupInfoPanel({
  chat,
  members,
  membersError,
  currentUserId,
  onClose,
}: GroupInfoPanelProps) {
  const navigate = useNavigate();
  const setMute = useSetChatMute(chat.id);
  const removeMember = useRemoveMember(chat.id);
  const leaveGroup = useLeaveGroup(chat.id);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ChatMember | null>(null);
  const [leaving, setLeaving] = useState(false);
  const title = chatTitle(chat);
  const me = members?.find((member) => member.user_id === currentUserId);
  const isAdmin = me?.role === "admin";
  const count = members?.length;

  return (
    <aside
      aria-labelledby="group-info-title"
      className="fixed inset-0 z-20 flex flex-col bg-surface desk:static desk:z-auto desk:w-panel desk:flex-none desk:border-l desk:border-border"
    >
      <header className="flex h-header-mobile flex-none items-center gap-2 border-b border-border pr-3 pl-5 desk:h-header">
        <h2 id="group-info-title" className="m-0 flex-1 text-[16px] leading-[22px] font-semibold">
          Group info
        </h2>
        <IconButton label="Close group info" icon="close" onClick={onClose} />
      </header>
      <div className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col overflow-y-auto">
        <div className="flex flex-col items-center gap-1 px-5 pt-6 pb-5">
          <div className="flex size-avatar-xl items-center justify-center">
            <Avatar seed={chat.id} name={title} shape="square" size="xl" />
          </div>
          <h3 className="m-0 mt-3 font-heading text-xl font-semibold">{title}</h3>
          <div className="text-sm text-text-3">
            Created {createdFormat.format(new Date(chat.created_at))}
            {count !== undefined && ` · ${count.toString()} ${count === 1 ? "member" : "members"}`}
          </div>
        </div>
        <div className="flex items-center gap-3 border-y border-border px-5 py-3">
          <span className="text-text-2">
            <Icon name={chat.muted ? "muted" : "bell"} />
          </span>
          <div className="min-w-0 flex-1">
            <div id="mute-label" className="text-md font-medium">
              Mute notifications
            </div>
            <div className="text-sm text-text-3">You will still see unread counts</div>
            {setMute.isError && (
              <div role="alert" className="text-sm text-danger">
                {errorMessage(setMute.error)}
              </div>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={chat.muted}
            aria-labelledby="mute-label"
            disabled={setMute.isPending}
            onClick={() => {
              setMute.mutate(!chat.muted);
            }}
            className={`relative h-7 w-[46px] flex-none rounded-[14px] transition-colors ${chat.muted ? "bg-accent" : "bg-border-input"}`}
          >
            <span
              className={`absolute top-0.5 size-6 rounded-full bg-surface shadow-1 transition-[left] ${chat.muted ? "left-5" : "left-0.5"}`}
            />
          </button>
        </div>
        <div className="flex items-center pt-4 pr-2 pb-1 pl-5">
          <h3 className="m-0 flex-1 text-sm font-semibold tracking-[.04em] text-text-2 uppercase">
            Members{count !== undefined && ` · ${count.toString()}`}
          </h3>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
              }}
              className="flex h-touch items-center gap-2 rounded-[10px] px-3 text-base font-semibold text-accent hover:bg-accent-soft"
            >
              <Icon name="plus" size={18} />
              Add
            </button>
          )}
        </div>
        {membersError !== null && membersError !== undefined && (
          <p role="alert" className="m-0 px-5 py-3 text-base text-danger">
            {errorMessage(membersError)}
          </p>
        )}
        <ul aria-label="Members" className="m-0 list-none p-0">
          {members?.map((member) => {
            const you = member.user_id === currentUserId;
            const role = roleLabel(chat, member);
            const manageable = isAdmin && !you && member.user_id !== chat.created_by;
            return (
              <li
                key={member.user_id}
                className="flex h-[60px] flex-none items-center gap-3 pr-3 pl-4"
              >
                <Avatar seed={member.user_id} name={member.username} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-md font-medium">
                    {member.username}
                    {you && " (you)"}
                  </div>
                  <div className="text-sm text-text-3">@{member.username}</div>
                </div>
                {role !== null && (
                  <span
                    className={`flex-none rounded-pill px-2 py-0.5 text-xs font-medium ${role === "Owner" ? "bg-accent-soft text-on-accent-soft" : "bg-sunken text-text-2"}`}
                  >
                    {role}
                  </span>
                )}
                {manageable ? (
                  <MenuButton
                    label={`Manage ${member.username}`}
                    icon="more"
                    actions={[
                      {
                        id: "remove",
                        label: "Remove from group",
                        icon: "trash",
                        danger: true,
                        onSelect: () => {
                          removeMember.reset();
                          setRemoving(member);
                        },
                      },
                    ]}
                  />
                ) : (
                  <div className="w-10 flex-none" />
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-2 border-t border-border p-3">
          <button
            type="button"
            onClick={() => {
              leaveGroup.reset();
              setLeaving(true);
            }}
            className="flex h-touch w-full items-center gap-3 rounded-[10px] px-3 text-md font-medium text-danger hover:bg-danger-soft"
          >
            <Icon name="leave" />
            Leave group
          </button>
        </div>
      </div>
      <AddMembersDialog
        open={adding}
        chatId={chat.id}
        memberIds={members?.map((member) => member.user_id) ?? []}
        onClose={() => {
          setAdding(false);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.username ?? ""}?`}
        description="They will lose access to this group and its history."
        confirmLabel="Remove"
        pending={removeMember.isPending}
        error={removeMember.error}
        onClose={() => {
          setRemoving(null);
        }}
        onConfirm={() => {
          if (removing !== null) {
            removeMember.mutate(removing.user_id, {
              onSuccess: () => {
                setRemoving(null);
              },
            });
          }
        }}
      />
      <ConfirmDialog
        open={leaving}
        title={`Leave ${title}?`}
        description="You will stop receiving messages from this group. Someone will have to add you back."
        confirmLabel="Leave"
        pending={leaveGroup.isPending}
        error={leaveGroup.error}
        onClose={() => {
          setLeaving(false);
        }}
        onConfirm={() => {
          leaveGroup.mutate(currentUserId, {
            onSuccess: () => {
              setLeaving(false);
              void navigate("/chats", { replace: true });
            },
          });
        }}
      />
    </aside>
  );
}
