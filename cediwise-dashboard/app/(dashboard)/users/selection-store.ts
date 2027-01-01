"use client";

import type { UserContact } from "@/lib/actions/users";
import { create } from "zustand";

interface UserSelectionStore {
  selected: Record<string, UserContact>;
  add: (contacts: UserContact[]) => void;
  remove: (ids: string[]) => void;
  clear: () => void;
}

/** Selected people, kept while the admin moves between pages and filters. */
export const useUserSelection = create<UserSelectionStore>((set) => ({
  selected: {},
  add: (contacts) => set(({ selected }) => ({
    selected: {
      ...selected,
      ...Object.fromEntries(contacts.map(({ id, email, phone, name }) => [id, { id, email, phone, name }])),
    },
  })),
  remove: (ids) => set(({ selected }) => ({
    selected: Object.fromEntries(Object.entries(selected).filter(([id]) => !ids.includes(id))),
  })),
  clear: () => set({ selected: {} }),
}));
