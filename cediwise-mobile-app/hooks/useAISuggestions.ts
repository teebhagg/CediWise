import { useState, useCallback } from "react";
import { supabase } from "@/utils/supabase";
import { getStoredAuthData, refreshStoredSession } from "@/utils/auth";
import { analytics } from "@/utils/analytics";
import { getAISuggestionErrorCategory } from "@/utils/aiSuggestionError";
import type { AIProfileSuggestions } from "@/types/ai";
import { log } from "@/utils/logger";

export interface UseAISuggestionsParams {
  salary: string;
  autoTax: boolean;
  incomeFrequency: string;
  lifeStage: string | null;
  spendingStyle: string | null;
  financialPriority: string | null;
  interests: string[];
  priorityExpenses?: string[];
  existingRecurring: string[];
  country?: string;
  /** Net or gross monthly income used for budget math (client-computed). */
  monthlyBudgetIncome?: number;
}

/**
 * supabase-js puts the failed HTTP response on `error.context`. Our function returns `error`;
 * the Supabase gateway returns `message`. Fall back to the HTTP status so the cause is visible.
 */
async function readServerErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: Response } | null)?.context;
  if (!context || typeof context.json !== "function") return null;
  try {
    const body = (await context.json()) as { error?: unknown; message?: unknown };
    if (typeof body?.error === "string") return body.error;
    if (typeof body?.message === "string") return `http_${context.status}_${body.message}`.slice(0, 80);
    return `http_${context.status}`;
  } catch {
    return `http_${context.status}`;
  }
}

async function resolveAccessToken(): Promise<string | null> {
  await refreshStoredSession();
  const s = await getStoredAuthData();
  return s?.accessToken ?? null;
}

// In-memory only: cleared on app restart, and keyed by user id so accounts on one device never share results.
const SUGGESTION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SUGGESTION_CACHE_MAX_ENTRIES = 5;
const suggestionCache = new Map<string, { savedAt: number; value: AIProfileSuggestions }>();

/** The user id is the JWT `sub` claim; reading it needs no network call. */
function userIdFromToken(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Null means "do not cache" (for example when the user id cannot be read). */
function suggestionCacheKey(token: string, params: UseAISuggestionsParams): string | null {
  const userId = userIdFromToken(token);
  return userId ? `${userId}|${JSON.stringify(params)}` : null;
}

function readSuggestionCache(key: string | null): AIProfileSuggestions | null {
  if (!key) return null;
  const hit = suggestionCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.savedAt > SUGGESTION_CACHE_TTL_MS) {
    suggestionCache.delete(key);
    return null;
  }
  return JSON.parse(JSON.stringify(hit.value)) as AIProfileSuggestions;
}

function writeSuggestionCache(key: string | null, value: AIProfileSuggestions): void {
  if (!key) return;
  suggestionCache.delete(key);
  suggestionCache.set(key, { savedAt: Date.now(), value: JSON.parse(JSON.stringify(value)) });
  while (suggestionCache.size > SUGGESTION_CACHE_MAX_ENTRIES) {
    const oldest = suggestionCache.keys().next().value;
    if (oldest === undefined) break;
    suggestionCache.delete(oldest);
  }
}

export function useAISuggestions() {
  const [suggestions, setSuggestions] = useState<AIProfileSuggestions | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSuggestions = useCallback(async (params: UseAISuggestionsParams) => {
    setIsLoading(true);
    setError(null);
    analytics.track("ai_suggestions_requested", {
      lifeStage: params.lifeStage,
      priority: params.financialPriority
    });

    try {
      const token = await resolveAccessToken();
      if (!token || !supabase) {
        throw new Error("auth_not_configured");
      }

      const salaryValue = parseFloat(params.salary.replace(/,/g, ""));
      if (isNaN(salaryValue)) {
        throw new Error("invalid_salary");
      }

      // Same user and same inputs: reuse the last result instead of spending AI tokens again.
      const cacheKey = suggestionCacheKey(token, params);
      const cached = readSuggestionCache(cacheKey);
      if (cached) {
        setSuggestions(cached);
        analytics.track("ai_suggestions_cached", {});
        return cached;
      }

      const { data, error: rpcError } = await supabase.functions.invoke("ai-suggest-profile", {
        body: {
          salary: parseFloat(params.salary.replace(/,/g, "")) || 0,
          autoTax: params.autoTax,
          incomeFrequency: params.incomeFrequency,
          lifeStage: params.lifeStage,
          spendingStyle: params.spendingStyle,
          financialPriority: params.financialPriority,
          interests: params.interests,
          priorityExpenses: params.priorityExpenses ?? [],
          existingRecurring: params.existingRecurring,
          country: params.country ?? "GH",
          monthlyBudgetIncome: params.monthlyBudgetIncome,
        },
        headers: { Authorization: `Bearer ${token}` }
      });

      if (rpcError) throw rpcError;

      if (!data || !data.suggestions) {
        throw new Error("Invalid response from AI service");
      }

      // Wrap suggestions with 'accepted' state
      const raw = data.suggestions;
      // Server normalizeProfileSuggestion is authoritative; avoid re-deduping client-side.
      const wrapped: AIProfileSuggestions = {
        ...raw,
        categories: (raw.categories || []).map((c: { id: string; name: string; bucket: string; suggestedLimit: number; reason?: string; confidence?: number }) => ({ ...c, accepted: false })),
        recurringExpenses: (raw.recurringExpenses || []).map((r: { id: string; name: string; amount: number; bucket: string; reason?: string; confidence?: number }) => ({ ...r, accepted: false })),
        goals: (raw.goals || []).map((g: { id?: string; type: string; amount: number; timelineMonths: number; reason?: string; confidence?: number }, idx: number) => ({
          ...g,
          id: g.id || `goal-${idx}-${Date.now()}`,
          accepted: false,
        })),
        economicContext: data.economicContext,
      };

      writeSuggestionCache(cacheKey, wrapped);
      setSuggestions(wrapped);
      analytics.track("ai_suggestions_received", {
        categoryCount: wrapped.categories.length,
        recurringCount: wrapped.recurringExpenses.length
      });
      return wrapped;
    } catch (e) {
      const errorCategory = getAISuggestionErrorCategory(e);
      // Keep the server's error code (for example ai_consent_required) so the screen can react to it.
      const serverCode = await readServerErrorCode(e);
      const code = serverCode ?? errorCategory;
      log.error("[useAISuggestions]", code);
      setError("Couldn't get AI suggestions right now. Continue manually, or try again later.");
      analytics.track("ai_suggestions_error", { message: code });
      throw new Error(code);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const toggleCategory = useCallback((id: string) => {
    setSuggestions(prev => {
      if (!prev) return null;
      return {
        ...prev,
        categories: prev.categories.map(c => c.id === id ? { ...c, accepted: !c.accepted } : c)
      };
    });
  }, []);

  const toggleRecurring = useCallback((id: string) => {
    setSuggestions(prev => {
      if (!prev) return null;
      return {
        ...prev,
        recurringExpenses: prev.recurringExpenses.map(r => r.id === id ? { ...r, accepted: !r.accepted } : r)
      };
    });
  }, []);

  const toggleGoal = useCallback((id: string) => {
    setSuggestions(prev => {
      if (!prev) return null;
      return {
        ...prev,
        goals: prev.goals.map(g => g.id === id ? { ...g, accepted: !g.accepted } : g)
      };
    });
  }, []);

  const clearSuggestions = useCallback(() => {
    setSuggestions(null);
    setError(null);
    setIsLoading(false);
  }, []);

  return {
    suggestions,
    isLoading,
    error,
    fetchSuggestions,
    toggleCategory,
    toggleRecurring,
    toggleGoal,
    clearSuggestions
  };
}
