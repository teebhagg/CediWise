import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { uuidv4 } from "@/utils/uuid";

export interface AIChatShellState {
  open: boolean;
  /** Budget and debt chat conversation. */
  sessionId: string;
  /** Business (SME) chat conversation, kept apart from the budget one. */
  smeSessionId: string;
  /** Session ids that hold SME messages on this device, used to split chat history. */
  smeSessionIds: string[];
  remainingChats: number | null;
  chatLimit: number | null;
  setOpen: (open: boolean) => void;
  setUsageMeta: (remaining: number | null, limit: number | null) => void;
  /** Start a fresh budget conversation id (e.g. after 24h — caller decides). */
  resetSession: () => void;
  /** Start a fresh SME conversation id. */
  resetSmeSession: () => void;
  /** Remember that a session holds SME messages. */
  markSmeSession: (sessionId: string) => void;
  resetForLogout: () => void;
}

export const useAIChatShellStore = create<AIChatShellState>()(
  persist(
    (set, get) => ({
      open: false,
      sessionId: uuidv4(),
      smeSessionId: uuidv4(),
      smeSessionIds: [],
      remainingChats: null,
      chatLimit: null,
      setOpen: (open) => set({ open }),
      setUsageMeta: (remainingChats, chatLimit) => set({ remainingChats, chatLimit }),
      resetSession: () => set({ sessionId: uuidv4() }),
      resetSmeSession: () => set({ smeSessionId: uuidv4() }),
      markSmeSession: (sessionId) => {
        if (get().smeSessionIds.includes(sessionId)) return;
        set({ smeSessionIds: [...get().smeSessionIds, sessionId] });
      },
      resetForLogout: () =>
        set({
          open: false,
          sessionId: uuidv4(),
          smeSessionId: uuidv4(),
          smeSessionIds: [],
          remainingChats: null,
          chatLimit: null,
        }),
    }),
    {
      name: "ai-chat-session-storage",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        sessionId: state.sessionId,
        smeSessionId: state.smeSessionId,
        smeSessionIds: state.smeSessionIds,
      }),
    }
  )
);
