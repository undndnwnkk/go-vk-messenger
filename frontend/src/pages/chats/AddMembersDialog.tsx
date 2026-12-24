import { useId, useState } from "react";

import { errorMessage } from "../../api/errors";
import { useAddMember } from "../../api/mutations";
import { Avatar } from "../../components/Avatar";
import { Dialog } from "../../components/Dialog";
import { IconButton } from "../../components/IconButton";
import { SearchField } from "../../components/SearchField";
import { FormAlert } from "../auth/FormAlert";
import { PeopleStatus } from "./new/PeopleStatus";
import { SectionLabel } from "./new/SectionLabel";
import { usePeopleSearch } from "./new/usePeopleSearch";

interface AddMembersDialogProps {
  open: boolean;
  chatId: string;
  memberIds: readonly string[];
  onClose: () => void;
}

export function AddMembersDialog({ open, chatId, memberIds, onClose }: AddMembersDialogProps) {
  const titleId = useId();
  return (
    <Dialog open={open} labelledBy={titleId} onClose={onClose}>
      <AddMembersContent
        titleId={titleId}
        chatId={chatId}
        memberIds={memberIds}
        onClose={onClose}
      />
    </Dialog>
  );
}

function AddMembersContent({
  titleId,
  chatId,
  memberIds,
  onClose,
}: Omit<AddMembersDialogProps, "open"> & { titleId: string }) {
  const [query, setQuery] = useState("");
  const people = usePeopleSearch(query);
  const addMember = useAddMember(chatId);
  const members = new Set(memberIds);
  const users = people.data ?? [];

  return (
    <>
      <header className="flex h-header flex-none items-center gap-2 pr-3 pl-6">
        <h2 id={titleId} className="m-0 flex-1 text-lg font-semibold">
          Add members
        </h2>
        <IconButton label="Close" icon="close" onClick={onClose} />
      </header>
      <div className="px-6 pb-3">
        <SearchField
          label="Search people"
          placeholder="Search by username"
          data-autofocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
        />
      </div>
      {addMember.isError && (
        <div className="px-6 pb-2">
          <FormAlert message={errorMessage(addMember.error)} />
        </div>
      )}
      <SectionLabel>{people.isContacts ? "Contacts" : "People"}</SectionLabel>
      <div className="flex min-h-0 flex-1 [scrollbar-width:thin] flex-col overflow-y-auto pb-3">
        <PeopleStatus
          isPending={people.isPending}
          error={people.error}
          isEmpty={users.length === 0}
          isContacts={people.isContacts}
        />
        <ul aria-label="People" className="m-0 list-none p-0">
          {users.map((user) => {
            const added = members.has(user.id);
            return (
              <li key={user.id} className="flex h-14 flex-none items-center gap-3 px-6">
                <Avatar seed={user.id} name={user.username} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-md leading-5 font-medium">{user.username}</div>
                  <div className="truncate text-sm text-text-3">@{user.username}</div>
                </div>
                {added ? (
                  <span className="text-sm font-medium text-text-3">In group</span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Add ${user.username}`}
                    disabled={addMember.isPending && addMember.variables === user.id}
                    onClick={() => {
                      addMember.mutate(user.id);
                    }}
                    className="h-9 rounded-md px-3 text-base font-semibold text-accent hover:bg-accent-soft disabled:opacity-60"
                  >
                    Add
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
