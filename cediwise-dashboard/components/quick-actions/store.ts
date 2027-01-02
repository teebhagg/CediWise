import type { CustomerMatch } from "@/lib/actions/customers";
import type { OutreachKey } from "@/lib/outreach/messages";
import { create } from "zustand";

export type QuickAction = "case" | "email" | "sms";

export type QuickActionTarget = {
  customer?: CustomerMatch | null;
  /** When the account's details are not loaded, only its ID. */
  userId?: string;
  feedbackId?: string;
  websiteReportId?: string;
  /** The ready-written message to start from. */
  message?: OutreachKey | null;
};

type State = {
  menuOpen: boolean;
  /** Set while the menu is asking who an action is for. */
  pickFor: QuickAction | null;
  /** `id` changes on every start, so each dialog opens with a clean form. */
  active: { id: number; action: QuickAction; target: QuickActionTarget } | null;
  openMenu: (pickFor?: QuickAction | null) => void;
  closeMenu: () => void;
  start: (action: QuickAction, target: QuickActionTarget) => void;
  finish: () => void;
};

let nextId = 0;

export const useQuickActions = create<State>((set) => ({
  menuOpen: false,
  pickFor: null,
  active: null,
  openMenu: (pickFor = null) => set({ menuOpen: true, pickFor }),
  closeMenu: () => set({ menuOpen: false }),
  start: (action, target) => set({ menuOpen: false, active: { id: ++nextId, action, target } }),
  finish: () => set({ active: null }),
}));
