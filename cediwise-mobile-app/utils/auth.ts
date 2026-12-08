import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { log } from "./logger";
import type { Session as SupabaseAuthSession, User as SupabaseAuthUser } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { getPlainLanguageErrorDescription } from "./plainLanguageErrors";
import * as Sentry from "@sentry/react-native";
import {
  formatAuthProviderDisplayValue,
  isApplePrivateRelayEmail,
} from "./authProviderDisplay";
import { isPhoneOtpAvailable } from "./authSunset";
import { planSignOutWipe } from "./signOutStorage";
import {
  classifyExistingProviderIdentity,
  isGoogleSignInSuccess,
  identityLinkUserMatches,
  runExclusiveProviderLink,
  runExclusiveAuthSessionOperation,
} from "./authIdentityPolicy";
import {
  getAuthSessionEpoch as readAuthSessionEpoch,
  invalidateAuthSessionState,
  isAuthSessionEpochCurrent,
  isAuthSessionExplicitlyInvalidated,
  markAuthSessionStateAuthenticated,
} from "./authSessionPolicy";

export { formatAuthProviderDisplayValue, isApplePrivateRelayEmail };
export { runExclusiveAuthSessionOperation };

export function invalidateAuthSessionForLogout(): void {
  invalidateAuthSessionState();
  firebaseOtpRequestGeneration += 1;
  firebasePhoneConfirmation = null;
}

export function getAuthSessionEpoch(): number {
  return readAuthSessionEpoch();
}

export function markAuthSessionAuthenticated(): void {
  markAuthSessionStateAuthenticated();
}

type FirebasePhoneConfirmation = {
  confirm: (
    code: string
  ) => Promise<{ user: { getIdToken: (force?: boolean) => Promise<string> } }>;
  normalizedPhone: string;
  authSessionEpoch: number;
  requestGeneration: number;
};

/** Firebase Phone Auth challenge bound to its phone and auth intent. */
let firebasePhoneConfirmation: FirebasePhoneConfirmation | null = null;
let firebaseOtpRequestGeneration = 0;
let firebaseOtpVerificationInFlight = false;

function clearFirebasePhoneConfirmation(requestGeneration: number): void {
  if (firebasePhoneConfirmation?.requestGeneration === requestGeneration) {
    firebasePhoneConfirmation = null;
  }
}

/** Message shown when Firebase native module is missing (e.g. in Expo Go). */
export const FIREBASE_PHONE_UNAVAILABLE_MESSAGE =
  "Phone sign-in requires a development build. Use “Continue with Google” here, or run: npx expo run:ios (or run:android).";

function getFirebaseAuth(): unknown {
  if (Platform.OS === "web") return null;
  // Firebase native modules are not available in Expo Go
  const appOwnership = Constants.appOwnership ?? "";
  if (appOwnership === "expo") return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@react-native-firebase/auth").default;
  } catch {
    return null;
  }
}

/** Normalize phone to E.164 for Firebase (e.g. +233xxxxxxxxx). */
function normalizePhoneForFirebase(phone: string): string {
  let s = (phone || "").trim().replace(/\s/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("0")) s = "233" + s.slice(1);
  if (s.length > 0 && !s.startsWith("233")) s = "233" + s;
  return s.startsWith("233") ? "+" + s : "+233" + s;
}

export type AuthResult = {
  success: boolean;
  error?: string;
  /** Set on success when caller should use persisted auth (e.g. OTP flow). */
  stored?: StoredAuthData | null;
};

const LOCAL_EMAIL_OTP_CODE_LENGTH = 6;

function isLocalSupabaseHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost")
  ) {
    return true;
  }

  const octets = normalized.split(".");
  if (
    octets.length !== 4 ||
    octets.some((octet) => !/^\d{1,3}$/.test(octet) || Number(octet) > 255)
  ) {
    return false;
  }

  const [first, second] = octets.map(Number);
  return (
    first === 10 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 169 && second === 254)
  );
}

/** Local email OTP must never be available in release builds or against a hosted project. */
export function isLocalEmailOtpEnabled(): boolean {
  const isDevelopmentRuntime = typeof __DEV__ !== "undefined" && __DEV__;
  if (
    !isDevelopmentRuntime ||
    process.env.EXPO_PUBLIC_DEV_EMAIL_OTP_ENABLED !== "true"
  ) {
    return false;
  }

  const configuredUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  if (!configuredUrl) return false;

  try {
    return isLocalSupabaseHostname(new URL(configuredUrl).hostname);
  } catch {
    return false;
  }
}

export type StoredUserData = {
  id: string;
  email: string;
  phone?: string;
  name?: string;
  avatar?: string;
  lastLogin: string;
};

/**
 * Returns the contact to display (phone or email) for profile/settings.
 * When email contains cediwise.phone (phone auth), prefers phone.
 */
export function getDisplayContact(user: StoredUserData | null | undefined): {
  value: string;
  isPhone: boolean;
} {
  if (!user) return { value: "", isPhone: false };
  if (user.email?.includes("cediwise.phone") && user.phone) {
    return { value: user.phone, isPhone: true };
  }
  return { value: user.email || "", isPhone: false };
}

export type StoredAuthData = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  /**
   * Access token expiry, milliseconds since epoch (Date.now()).
   */
  expiresAt: number;
  user: StoredUserData;
};

export const REFRESH_BUFFER_MS = 2 * 60 * 1000; // 2 minutes before expiry

const CEDIWISE_AUTH_KEY = "@cediwise_auth";
/** SecureStore allows only alphanumeric, ".", "-", "_" — no "@" */
const CEDIWISE_AUTH_SECURE_KEY = "cediwise_auth";
const CEDIWISE_STORAGE_PREFIX = "@cediwise_";

const isWeb = Platform.OS === "web";
/** Use OAuth + WebBrowser for Google sign-in on web and in Expo Go (no native Google Sign-In SDK). */
const useWebGoogleSignIn =
  isWeb ||
  ((Platform.OS === "ios" || Platform.OS === "android") &&
    (Constants.appOwnership ?? "") === "expo");

async function setAuthStorage(value: string): Promise<void> {
  if (isWeb) {
    await AsyncStorage.setItem(CEDIWISE_AUTH_KEY, value);
  } else {
    await SecureStore.setItemAsync(CEDIWISE_AUTH_SECURE_KEY, value);
  }
}

async function getAuthStorage(): Promise<string | null> {
  if (isWeb) {
    return AsyncStorage.getItem(CEDIWISE_AUTH_KEY);
  }
  return SecureStore.getItemAsync(CEDIWISE_AUTH_SECURE_KEY);
}

async function removeAuthStorage(): Promise<void> {
  if (isWeb) {
    await AsyncStorage.removeItem(CEDIWISE_AUTH_KEY);
  } else {
    await SecureStore.deleteItemAsync(CEDIWISE_AUTH_SECURE_KEY);
  }
}

const toNumber = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
};

function decodeJwtExpSeconds(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );
    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("binary");
    const payload = JSON.parse(decoded) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

function isJwtExpired(token: string, bufferSec = 0): boolean {
  const exp = decodeJwtExpSeconds(token);
  if (exp == null) return false;
  return exp <= Math.floor(Date.now() / 1000) + bufferSec;
}

const isAccessTokenExpired = (authData: StoredAuthData): boolean => {
  if (isJwtExpired(authData.accessToken)) return true;
  if (!authData.expiresAt) return false;
  return Date.now() >= authData.expiresAt;
};

const shouldRefreshAccessToken = (authData: StoredAuthData): boolean => {
  if (isJwtExpired(authData.accessToken, REFRESH_BUFFER_MS / 1000)) return true;
  if (!authData.expiresAt) return true;
  return authData.expiresAt - Date.now() <= REFRESH_BUFFER_MS;
};

const classifyRefreshError = (
  error: unknown
): "invalid_refresh_token" | "network" | "unknown" => {
  const message =
    error && typeof error === "object" && "message" in error
      ? String((error as any).message ?? "")
      : String(error ?? "");
  const status =
    error && typeof error === "object" && "status" in error
      ? Number((error as any).status)
      : undefined;

  // Supabase typically returns `invalid_grant` for invalid refresh tokens.
  if (
    status &&
    status >= 400 &&
    status < 500 &&
    /(invalid_grant|invalid refresh token|refresh token)/i.test(message)
  ) {
    return "invalid_refresh_token";
  }

  // React Native fetch/network failures often surface as these strings.
  if (
    /network request failed|failed to fetch|networkerror|econnreset|timeout/i.test(
      message
    )
  ) {
    return "network";
  }

  return "unknown";
};

const getQueryParams = (url: string) => {
  const queryParams: Record<string, string> = {};
  // Supabase OAuth returns tokens in hash fragment: ...#access_token=...&refresh_token=...
  const [, fragment] = url.split("#");
  const queryString = fragment || url.split("?")[1] || "";
  if (queryString) {
    const pairs = queryString.split("&");
    pairs.forEach((pair) => {
      const [key, value] = pair.split("=");
      if (key && value) {
        try {
          queryParams[key] = decodeURIComponent(value);
        } catch {
          queryParams[key] = value;
        }
      }
    });
  }
  return queryParams;
};

/**
 * Handle OAuth callback when app is opened via deep link (common on Android).
 * Parses tokens from URL hash and establishes session.
 */
export async function handleOAuthCallbackFromUrl(
  url: string
): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  return runExclusiveAuthSessionOperation(async () => {
    try {
      const params = getQueryParams(url);
      const accessToken = params.access_token;
      const refreshToken = params.refresh_token;
      const expiresAtSeconds = toNumber(params.expires_at);
      const expiresInSeconds = toNumber(params.expires_in);

      if (!accessToken || !refreshToken) {
        return { success: false, error: "No tokens in OAuth callback URL" };
      }
      const { error } = await supabase!.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (error) return { success: false, error: error.message };
      markAuthSessionAuthenticated();

      const { data: sessionData, error: sessionError } = await supabase!.auth.getSession();
      if (sessionError || !sessionData?.session?.user) {
        return { success: false, error: sessionError?.message ?? "Failed to establish session" };
      }
      const userData = extractUserData(sessionData.session.user);
      const expiresIn = sessionData.session.expires_in || (expiresInSeconds ? Math.floor(expiresInSeconds) : undefined) || 3600;
      const expiresAt = typeof (sessionData.session as any).expires_at === "number"
        ? (sessionData.session as any).expires_at * 1000
        : expiresAtSeconds ? Math.floor(expiresAtSeconds) * 1000 : Date.now() + expiresIn * 1000;
      const stored = await persistAuthAndVerifyInternal({
        accessToken: sessionData.session.access_token,
        refreshToken: sessionData.session.refresh_token || "",
        expiresIn,
        expiresAt,
        user: userData,
      });
      return { success: true, stored };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to complete sign-in";
      log.error("OAuth callback from URL error:", message);
      return { success: false, error: message };
    }
  });
}

export async function requestOtp(phone: string): Promise<AuthResult> {
  if (firebaseOtpVerificationInFlight) {
    return { success: false, error: "Code verification is in progress. Wait for it to finish before requesting another code." };
  }
  const requestEpoch = getAuthSessionEpoch();
  if (!isPhoneOtpAvailable()) {
    return {
      success: false,
      error: "Phone sign-in ended on 1 February 2027. Continue with Google or Apple, or contact support if you cannot access your account.",
    };
  }
  const firebaseAuth = getFirebaseAuth();
  if (!firebaseAuth) {
    return {
      success: false,
      error: FIREBASE_PHONE_UNAVAILABLE_MESSAGE,
    };
  }
  let requestGeneration = 0;
  try {
    const normalized = normalizePhoneForFirebase(phone);
    if (normalized.length < 10) {
      return { success: false, error: "Enter a valid phone number" };
    }
    requestGeneration = ++firebaseOtpRequestGeneration;
    firebasePhoneConfirmation = null;
    const authInstance =
      typeof firebaseAuth === "function" ? firebaseAuth() : null;
    if (!authInstance?.signInWithPhoneNumber) {
      return { success: false, error: FIREBASE_PHONE_UNAVAILABLE_MESSAGE };
    }
    const confirmation = await authInstance.signInWithPhoneNumber(normalized);
    if (
      !isAuthSessionEpochCurrent(requestEpoch) ||
      requestGeneration !== firebaseOtpRequestGeneration
    ) {
      return { success: false, error: "The sign-in request was interrupted by an account change. Try again." };
    }
    if (!isPhoneOtpAvailable()) {
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    const typedConfirmation = confirmation as Pick<FirebasePhoneConfirmation, "confirm">;
    firebasePhoneConfirmation = {
      confirm: (code) => typedConfirmation.confirm(code),
      normalizedPhone: normalized,
      authSessionEpoch: requestEpoch,
      requestGeneration,
    };
    return { success: true };
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Unable to send code";
    if (!isPhoneOtpAvailable()) {
      clearFirebasePhoneConfirmation(requestGeneration);
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    if (
      typeof message === "string" &&
      /RNFB|Native module.*not found/i.test(message)
    ) {
      return { success: false, error: FIREBASE_PHONE_UNAVAILABLE_MESSAGE };
    }
    if (
      typeof message === "string" &&
      /invalid.*phone|invalid.*number/i.test(message)
    ) {
      return { success: false, error: "Invalid phone number" };
    }
    if (
      typeof message === "string" &&
      /too many requests|quota/i.test(message)
    ) {
      return { success: false, error: "Too many attempts. Try again later." };
    }
    return { success: false, error: "Could not send a sign-in code. Check the number and try again." };
  }
}

/** Request a real Supabase email OTP for the local development stack only. */
export async function requestLocalEmailOtp(email: string): Promise<AuthResult> {
  if (!isLocalEmailOtpEnabled()) {
    return { success: false, error: "Local email sign-in is disabled in this build." };
  }
  if (!supabase) return { success: false, error: "App not configured" };

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { success: false, error: "Enter a valid email address" };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: { shouldCreateUser: true },
    });
    if (error) return {
      success: false,
      error: getPlainLanguageErrorDescription(error.message) ?? "Couldn't send your sign-in code right now. Please try again in a moment.",
    };
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: getPlainLanguageErrorDescription(e instanceof Error ? e.message : undefined) ?? "Couldn't send your sign-in code right now. Please try again in a moment.",
    };
  }
}

/** Verify a local email OTP and persist it through CediWise's existing auth store. */
export async function verifyLocalEmailOtp(
  email: string,
  code: string,
): Promise<AuthResult> {
  if (!isLocalEmailOtpEnabled()) {
    return { success: false, error: "Local email sign-in is disabled in this build." };
  }
  if (!supabase) return { success: false, error: "App not configured" };
  return runExclusiveAuthSessionOperation(async () => {

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedCode = code.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { success: false, error: "Enter a valid email address" };
  }
  if (!new RegExp(`^\\d{${LOCAL_EMAIL_OTP_CODE_LENGTH}}$`).test(normalizedCode)) {
    return { success: false, error: `Enter all ${LOCAL_EMAIL_OTP_CODE_LENGTH} digits` };
  }

  try {
    const { data, error } = await supabase!.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedCode,
      type: "email",
    });
    if (error) {
      const message = /invalid|expired|token/i.test(error.message)
        ? "Invalid or expired code"
        : error.message;
      return { success: false, error: message };
    }
    if (!data.session) {
      return { success: false, error: "Supabase did not return a sign-in session" };
    }
    markAuthSessionAuthenticated();

    const session = data.session;
    const expiresIn = session.expires_in || 3600;
    const expiresAt =
      typeof session.expires_at === "number"
        ? session.expires_at * 1000
        : Date.now() + expiresIn * 1000;
    const stored = await persistAuthAndVerifyInternal({
      accessToken: session.access_token,
      refreshToken: session.refresh_token || "",
      expiresIn,
      expiresAt,
      user: extractUserData(session.user),
    });
    if (!stored?.user?.id) {
      return {
        success: false,
        error: "We couldn't save your sign-in on this device. Tap to try again.",
      };
    }

    return { success: true, stored };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Unable to verify the local sign-in code",
    };
  }
  });
}

export async function verifyOtp(
  phone: string,
  code: string
): Promise<AuthResult> {
  return verifyOtpAndStore(phone, code);
}

/**
 * Update the user's display name in Supabase auth and local storage.
 * Used after phone OTP sign-in when the user has no name set.
 */
export async function updateUserProfileName(name: string): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  const trimmed = (name || "").trim();
  if (!trimmed) return { success: false, error: "Please enter your name" };
  return runExclusiveAuthSessionOperation(async () => { try {
    const { data, error } = await supabase!.auth.updateUser({
      data: { full_name: trimmed },
    });
    if (error) return { success: false, error: error.message };
    if (!data?.user)
      return { success: false, error: "Could not update profile" };
    const authData = await getStoredAuthData({ allowExpired: true });
    if (authData) {
      const userData = extractUserData(data.user);
      const updated = {
        ...authData,
        user: { ...authData.user, name: userData.name ?? trimmed },
      };
      const stored = await persistAuthAndVerifyInternal(updated);
      return { success: true, stored };
    }
    return { success: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not save name";
    return { success: false, error: message };
  }
  });
}

/** How the user signed in; used in profile UI (read-only). */
export type AuthProviderKind =
  | "google"
  | "apple"
  | "phone"
  | "email"
  | "unknown";

export type AuthProviderInfo = {
  kind: AuthProviderKind;
  /** Short label, e.g. "Google", "Phone number" */
  label: string;
  /** Email or phone shown as secondary line */
  displayValue: string;
};

function formatProviderInfo(info: AuthProviderInfo): AuthProviderInfo {
  return {
    ...info,
    displayValue: formatAuthProviderDisplayValue(info.displayValue),
  };
}

/**
 * Infer sign-in method from local user when the server user is unavailable.
 */
export function getAuthProviderInfoFromStoredUser(
  user: StoredUserData | null | undefined,
): AuthProviderInfo {
  if (!user) {
    return formatProviderInfo({ kind: "unknown", label: "Account", displayValue: "" });
  }
  const contact = getDisplayContact(user);
  if (contact.isPhone) {
    return formatProviderInfo({
      kind: "phone",
      label: "Phone number",
      displayValue: contact.value,
    });
  }
  if (user.email) {
    return formatProviderInfo({ kind: "email", label: "Email", displayValue: user.email });
  }
  return formatProviderInfo({
    kind: "unknown",
    label: "Account",
    displayValue: user.phone || "",
  });
}

function getAuthProviderInfoFromApiUser(
  user: SupabaseAuthUser,
  stored: StoredUserData | null | undefined,
): AuthProviderInfo {
  const email = user.email ?? "";
  const isCediwisePhone = email.includes("cediwise.phone");
  const firstIdentity = user.identities?.[0];
  const fromMeta = (user.app_metadata as { provider?: string } | null)?.provider;
  const raw = (
    firstIdentity?.provider ||
    fromMeta ||
    "unknown"
  ).toLowerCase();
  const phoneFromApi = user.phone;
  const phoneStored = stored?.phone;

  if (isCediwisePhone && (phoneFromApi || phoneStored)) {
    return formatProviderInfo({
      kind: "phone",
      label: "Phone number",
      displayValue: (phoneFromApi || phoneStored) as string,
    });
  }

  if (raw === "google") {
    return formatProviderInfo({
      kind: "google",
      label: "Google",
      displayValue: email || stored?.email || "",
    });
  }
  if (raw === "apple") {
    return formatProviderInfo({
      kind: "apple",
      label: "Apple",
      displayValue: email || stored?.email || "",
    });
  }
  if (raw === "phone" || raw === "sms" || raw === "twilio") {
    return formatProviderInfo({
      kind: "phone",
      label: "Phone number",
      displayValue: phoneFromApi || phoneStored || "",
    });
  }
  if (raw === "email" || firstIdentity?.provider === "email") {
    return formatProviderInfo({ kind: "email", label: "Email", displayValue: email || "" });
  }
  if (email && !isCediwisePhone) {
    return formatProviderInfo({ kind: "email", label: "Email", displayValue: email });
  }
  if (phoneFromApi || phoneStored) {
    return formatProviderInfo({
      kind: "phone",
      label: "Phone number",
      displayValue: phoneFromApi || phoneStored || "",
    });
  }
  return getAuthProviderInfoFromStoredUser(stored);
}

/**
 * Resolves the sign-in provider for the current session (Google, Apple, phone, or email).
 * Falls back to stored user if `getUser` is unavailable.
 */
export async function getAuthProviderInfo(
  options?: { storedUser?: StoredUserData | null },
): Promise<AuthProviderInfo> {
  const stored = options?.storedUser ?? (await getStoredAuthData())?.user;
  if (!supabase) {
    return getAuthProviderInfoFromStoredUser(stored);
  }
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) {
      return getAuthProviderInfoFromStoredUser(stored);
    }
    return getAuthProviderInfoFromApiUser(data.user, stored);
  } catch {
    return getAuthProviderInfoFromStoredUser(stored);
  }
}

/**
 * Store authentication data locally for offline access
 */
export async function storeAuthData(authData: StoredAuthData): Promise<void> {
  try {
    await setAuthStorage(JSON.stringify(authData));
  } catch (e) {
    throw e;
  }
}

/**
 * Store auth data and verify by reading back. Use after building authData from session/OTP.
 * Returns stored data on success, null if read-back failed.
 */
async function persistAuthAndVerifyInternal(
  authData: StoredAuthData
): Promise<StoredAuthData | null> {
  try {
    if (!supabase || isAuthSessionExplicitlyInvalidated()) return null;
    const { data, error } = await supabase.auth.getSession();
    const session = data.session;
    if (error || !session || session.user.id !== authData.user.id) return null;
    const expiresIn = session.expires_in || authData.expiresIn || 3600;
    const currentAuthData: StoredAuthData = {
      ...authData,
      accessToken: session.access_token,
      refreshToken: session.refresh_token || authData.refreshToken,
      expiresIn,
      expiresAt: typeof session.expires_at === "number"
        ? session.expires_at * 1000
        : Date.now() + expiresIn * 1000,
      user: { ...authData.user, ...extractUserData(session.user) },
    };
    await storeAuthData(currentAuthData);
    return await getStoredAuthData();
  } catch {
    return null;
  }
}

export function persistAuthAndVerify(
  authData: StoredAuthData,
): Promise<StoredAuthData | null> {
  return runExclusiveAuthSessionOperation(() => persistAuthAndVerifyInternal(authData));
}

/**
 * Retrieve stored authentication data
 */
export async function getStoredAuthData(options?: {
  /**
   * If true, returns stored auth even if access token is expired.
   * This enables “offline still logged in” UX and lets refresh logic decide.
   *
   * Default: true
   */
  allowExpired?: boolean;
}): Promise<StoredAuthData | null> {
  try {
    const allowExpired = options?.allowExpired ?? true;

    const data = await getAuthStorage();
    if (!data) return null;

    const authData = JSON.parse(data) as StoredAuthData;
    if (!allowExpired && isAccessTokenExpired(authData)) {
      return null;
    }

    return authData;
  } catch {
    return null;
  }
}

/**
 * Attempt to refresh the stored Supabase session from the refresh token
 */
let refreshInFlight: Promise<StoredAuthData | null> | null = null;

async function refreshStoredSessionUnlocked(
  overrideRefreshToken?: string
): Promise<StoredAuthData | null> {
  if (!supabase || isAuthSessionExplicitlyInvalidated()) return null;
  if (refreshInFlight) return refreshInFlight;

  try {
    const authData = await getStoredAuthData({ allowExpired: true });
    if (!authData) {
      return null;
    }

    // If token is still comfortably valid, no need to refresh.
    if (!shouldRefreshAccessToken(authData)) {
      // Ensure the Supabase client has an in-memory session for authenticated requests.
      // (We run Supabase with persistSession/autoRefreshToken disabled.)
      try {
        await supabase.auth.setSession({
          access_token: authData.accessToken,
          refresh_token: authData.refreshToken,
        });
      } catch (e) {
        // Non-fatal: keep local auth; user may be offline.
        Sentry.addBreadcrumb({
          category: "auth",
          message: "setSession from stored auth failed (non-fatal)",
          level: "warning",
          data: { reason: String(e) },
        });
        log.warn("setSession from stored auth failed (non-fatal):", e);
      }
      return authData;
    }

    const refreshToken = overrideRefreshToken || authData.refreshToken;
    if (!refreshToken) {
      await clearAuthData();
      await supabase.auth.signOut();
      return null;
    }

    refreshInFlight = (async () => {
      const response = await supabase.auth.refreshSession({
        refresh_token: refreshToken,
      });

      if (response.error || !response.data?.session) {
        const reason = classifyRefreshError(response.error);

        if (reason === "invalid_refresh_token") {
          log.warn("Session refresh failed (invalid refresh token)");
          await clearAuthData();
          await supabase.auth.signOut();
          return null;
        }

        // Network/unknown: keep local auth so user stays “logged in” offline.
        log.warn("Session refresh failed (non-fatal):", response.error);
        return authData;
      }

      const session = response.data.session;
      const userData = extractUserData(session.user);
      const expiresIn = session.expires_in || authData.expiresIn || 3600;
      const expiresAt =
        typeof (session as any).expires_at === "number"
          ? (session as any).expires_at * 1000
          : Date.now() + expiresIn * 1000;

      const refreshed: StoredAuthData = {
        accessToken: session.access_token,
        refreshToken: session.refresh_token || authData.refreshToken,
        expiresIn,
        expiresAt,
        user: userData,
      };

      await storeAuthData(refreshed);
      try {
        await supabase.auth.setSession({
          access_token: refreshed.accessToken,
          refresh_token: refreshed.refreshToken,
        });
      } catch (e) {
        Sentry.addBreadcrumb({
          category: "auth",
          message: "setSession after refresh failed (non-fatal)",
          level: "warning",
          data: { reason: String(e) },
        });
        log.warn("setSession after refresh failed (non-fatal):", e);
      }
      return refreshed;
    })();

    return await refreshInFlight;
  } catch (error) {
    const authData = await getStoredAuthData({ allowExpired: true });
    const reason = classifyRefreshError(error);

    if (reason === "invalid_refresh_token") {
      log.warn("Refresh threw (invalid refresh token)");
      await clearAuthData();
      await supabase.auth.signOut();
      return null;
    }

    if (reason === "network") {
      log.warn("Refresh threw (network); keeping local auth");
      return authData;
    }

    log.error("Error refreshing session:", error);
    return authData;
  } finally {
    refreshInFlight = null;
  }
}

export function refreshStoredSession(
  overrideRefreshToken?: string,
): Promise<StoredAuthData | null> {
  return runExclusiveAuthSessionOperation(() => refreshStoredSessionUnlocked(overrideRefreshToken));
}

async function readSignedInUserId(): Promise<string | null> {
  try {
    const raw = await getAuthStorage();
    return raw ? ((JSON.parse(raw) as Partial<StoredAuthData>).user?.id ?? null) : null;
  } catch {
    return null;
  }
}

async function wipeAppStorage(userId: string | null, discard: boolean): Promise<void> {
  const { remove, mark } = planSignOutWipe(await AsyncStorage.getAllKeys(), { userId, discard });
  // Mark first: a second wipe may run after the identity is already gone.
  if (mark) await AsyncStorage.setItem(mark, "1");
  if (remove.length > 0) await AsyncStorage.multiRemove(remove);
}

/**
 * Clear stored authentication data and app cache. The user's own sign-out
 * (`requireVerifiedCredentialRemoval`) removes everything; a forced sign-out keeps
 * that account's unsynced changes and drafts for its next sign-in.
 */
export async function clearAuthData(
  options: { requireVerifiedCredentialRemoval?: boolean } = {},
): Promise<void> {
  const userId = await readSignedInUserId();
  if (options.requireVerifiedCredentialRemoval) {
    await removeAuthStorage();
    if (await getAuthStorage()) {
      throw new Error("Could not verify that the saved authentication session was removed");
    }
    try {
      await wipeAppStorage(userId, true);
    } catch {
      // Cache cleanup is best-effort; auth credential removal above is required.
    }
    return;
  }

  try {
    await removeAuthStorage();
    await wipeAppStorage(userId, false);
  } catch {
    // Best-effort clear
  }
}

/**
 * Extract user data from Supabase session
 */
/**
 * Sign in with Apple only works on a physical iPhone/iPad. The iOS Simulator
 * typically fails with “authorization attempt failed for an unknown reason.”
 */
export function isAppleSignInEnvironmentSupported(): boolean {
  return Platform.OS === "ios" && Device.isDevice;
}

function formatAppleAuthorizationError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("unknown reason") ||
    lower.includes("authorization attempt failed")
  ) {
    return "Sign in with Apple doesn’t work in the Simulator. Use a real iPhone or iPad, or sign in with Google or phone.";
  }
  return message;
}

export function extractUserData(user: any): StoredUserData {
  return {
    id: user.id,
    email: user.email || "",
    phone: user.phone,
    name: user.user_metadata?.full_name,
    avatar: user.user_metadata?.avatar_url,
    lastLogin: new Date().toISOString(),
  };
}

export type LinkedAuthProviders = { google: boolean; apple: boolean };

function getIdTokenSubject(token: string): string | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "=",
    );
    const decoded =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("binary");
    const payload = JSON.parse(decoded) as { sub?: unknown };
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

async function getCurrentAuthUser(): Promise<SupabaseAuthUser | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}

async function linkNativeIdentity(
  provider: "google" | "apple",
  token: string,
  identityId: string,
  expectedUserId: string,
  expectedAuthEpoch: number,
  accessToken?: string,
): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  return runExclusiveProviderLink(async () => {
    try {
      const currentUser = await getCurrentAuthUser();
      const storedAuth = await getStoredAuthData({ allowExpired: true });
      if (
        !identityLinkUserMatches(expectedUserId, currentUser?.id ?? null) ||
        storedAuth?.user.id !== expectedUserId ||
        isAuthSessionExplicitlyInvalidated() ||
        !isAuthSessionEpochCurrent(expectedAuthEpoch)
      ) {
        return { success: false, error: "Your active account changed. Sign in again and retry." };
      }
      const currentIdentities = currentUser?.identities ?? [];
      const existingIdentity = classifyExistingProviderIdentity(currentIdentities, provider, identityId);
      if (existingIdentity !== "not-linked") {
        return existingIdentity === "same-identity"
          ? { success: true }
          : { success: false, error: `A different ${provider === "google" ? "Google" : "Apple"} account is already connected. Contact support if you need help changing it.` };
      }

      let linkError: { message?: string } | null = null;
      let linkedUserId: string | null = null;
      let linkedSession: SupabaseAuthSession | null = null;
      try {
      const { data, error } = await supabase!.auth.linkIdentity({ provider, token, ...(accessToken ? { access_token: accessToken } : {}) });
        linkError = error;
        linkedUserId = data?.user?.id ?? null;
        linkedSession = data?.session ?? null;
      } catch {
        linkError = { message: "network" };
      }

      // Resolve lost responses using one authoritative user snapshot, and never
      // persist a session until both initiating and returned identities match.
      const verifiedUser = await getCurrentAuthUser();
      if (
        !identityLinkUserMatches(expectedUserId, verifiedUser?.id ?? null, linkedUserId ?? undefined) ||
        isAuthSessionExplicitlyInvalidated() ||
        !isAuthSessionEpochCurrent(expectedAuthEpoch)
      ) {
        return { success: false, error: "Your active account changed. Sign in again and contact support if the account looks different." };
      }
      const after = classifyExistingProviderIdentity(verifiedUser?.identities ?? [], provider, identityId);
      if (linkError || !linkedSession) {
        if (after === "same-identity") return { success: true };
        const duplicate = after === "different-identity" || /already.*(linked|registered)|identity.*exists/i.test(linkError?.message ?? "");
        return { success: false, error: duplicate
          ? `That ${provider === "google" ? "Google" : "Apple"} account is already connected to another CediWise account. Sign in with it or contact support.`
          : "Could not confirm whether this sign-in method connected. Check Account security before retrying." };
      }
      if (after !== "same-identity") {
        return { success: false, error: "Could not confirm the connected sign-in method. Check your account security settings before retrying." };
      }
      const storedAuthAfterLink = await getStoredAuthData({ allowExpired: true });
      if (
        storedAuthAfterLink?.user.id !== expectedUserId ||
        isAuthSessionExplicitlyInvalidated() ||
        !isAuthSessionEpochCurrent(expectedAuthEpoch)
      ) {
        return { success: false, error: "Your active account changed. Sign in again and contact support if the account looks different." };
      }
      await storeAuthData({
        accessToken: linkedSession.access_token,
        refreshToken: linkedSession.refresh_token || "",
        expiresIn: linkedSession.expires_in || 3600,
        expiresAt: typeof linkedSession.expires_at === "number" ? linkedSession.expires_at * 1000 : Date.now() + (linkedSession.expires_in || 3600) * 1000,
        user: extractUserData(verifiedUser!),
      });
      return { success: true };
    } catch {
      return { success: false, error: "Could not connect this sign-in method. Check your connection and try again." };
    }
  });
}

export async function getLinkedAuthProviders(expectedUserId: string): Promise<
  { success: true; providers: LinkedAuthProviders } | { success: false; error: string }
> {
  if (!supabase) return { success: false, error: "App not configured" };
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.id !== expectedUserId) {
      return { success: false, error: "Could not check connected sign-in methods. Try again." };
    }
    return {
      success: true,
      providers: {
        google: (data.user.identities ?? []).some((identity) => identity.provider === "google"),
        apple: (data.user.identities ?? []).some((identity) => identity.provider === "apple"),
      },
    };
  } catch {
    return { success: false, error: "Could not check connected sign-in methods. Try again." };
  }
}

export async function linkGoogleIdentity(expectedUserId: string): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  if (useWebGoogleSignIn) {
    return { success: false, error: "Use a supported CediWise mobile build to connect Google." };
  }
  if (!expectedUserId) {
    return { success: false, error: "Your sign-in has expired. Sign in again, then retry." };
  }
  const expectedAuthEpoch = getAuthSessionEpoch();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { GoogleSignin } = require("@react-native-google-signin/google-signin");
    if (Platform.OS === "android") {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }
    const userInfo = await GoogleSignin.signIn();
    if (!isGoogleSignInSuccess(userInfo)) {
      return { success: false, error: "Google connection cancelled." };
    }
    const idToken = userInfo.data.idToken;
    const subject = userInfo.data.user.id || (idToken ? getIdTokenSubject(idToken) : null);
    if (!idToken || !subject) {
      return { success: false, error: "Google did not return the sign-in details needed to connect this account. Try again." };
    }
    if (!isAuthSessionEpochCurrent(expectedAuthEpoch)) {
      return { success: false, error: "Account state changed while Google was opening. Retry from Account security." };
    }
    return linkNativeIdentity("google", idToken, subject, expectedUserId, expectedAuthEpoch);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
    if (/CANCELED|SIGN_IN_CANCELLED/i.test(code)) {
      return { success: false, error: "Google connection cancelled." };
    }
    if (/IN_PROGRESS/i.test(code)) {
      return { success: false, error: "Google sign-in is already in progress. Try again in a moment." };
    }
    return { success: false, error: "Could not connect Google. Check your connection and try again." };
  }
}

export async function linkAppleIdentity(expectedUserId: string): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  if (!isAppleSignInEnvironmentSupported()) {
    return { success: false, error: "Apple sign-in linking is available on a supported physical iPhone or iPad." };
  }
  if (!expectedUserId) {
    return { success: false, error: "Your sign-in has expired. Sign in again, then retry." };
  }
  const expectedAuthEpoch = getAuthSessionEpoch();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AppleAuthentication = require("expo-apple-authentication");
    if (!(await AppleAuthentication.isAvailableAsync())) {
      return { success: false, error: "Apple sign-in is unavailable on this device." };
    }
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      clientId: "com.cediwise.app",
    });
    if (!credential.identityToken || !credential.user) {
      return { success: false, error: "Apple did not return the sign-in details needed to connect this account. Try again." };
    }
    if (!isAuthSessionEpochCurrent(expectedAuthEpoch)) {
      return { success: false, error: "Account state changed while Apple was opening. Retry from Account security." };
    }
    return linkNativeIdentity("apple", credential.identityToken, credential.user, expectedUserId, expectedAuthEpoch);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/cancel/i.test(message)) return { success: false, error: "Apple connection cancelled." };
    return { success: false, error: "Could not connect Apple. Check your connection and try again." };
  }
}

/**
 * Supabase OAuth + in-app browser (Google on web / Expo Go only).
 */
async function signInWithOAuthBrowser(): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  const label = "Google";
  try {
    const redirectUrl = Linking.createURL("auth/callback");

    log.debug(`Redirect URL (${label}):`, redirectUrl);

    const { data, error: urlError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: redirectUrl,
      },
    });

    if (urlError || !data?.url) {
      return {
        success: false,
        error: urlError?.message ?? `Failed to initiate ${label} sign-in`,
      };
    }

    log.debug(`OAuth URL (${label}):`, data.url);

    const result: any = await WebBrowser.openAuthSessionAsync(
      data.url,
      redirectUrl
    );

    log.debug(`OAuth browser result type (${label}):`, result.type);

    if (result.type === "success") {
      const params: any = getQueryParams(result.url);
      const accessToken = params.access_token;
      const refreshToken = params.refresh_token;
      const expiresAtSeconds = toNumber(params.expires_at);
      const expiresInSeconds = toNumber(params.expires_in);

      const user = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (user.error) {
        log.error(`Session set error (${label}):`, user.error);
        return { success: false, error: user.error.message };
      }
      markAuthSessionAuthenticated();

      await new Promise((resolve) => setTimeout(resolve, 1000));

      const { data: sessionData, error } = await supabase.auth.getSession();

      if (error) {
        log.error(`Session retrieval error (${label}):`, error);
        return { success: false, error: error.message };
      }

      if (sessionData.session && sessionData.session.user) {
        const userData = extractUserData(sessionData.session.user);
        const expiresIn =
          sessionData.session.expires_in ||
          (expiresInSeconds ? Math.floor(expiresInSeconds) : undefined) ||
          3600;
        const expiresAt =
          typeof (sessionData.session as any).expires_at === "number"
            ? (sessionData.session as any).expires_at * 1000
            : expiresAtSeconds
            ? Math.floor(expiresAtSeconds) * 1000
            : Date.now() + expiresIn * 1000;

        const authData: StoredAuthData = {
          accessToken: sessionData.session.access_token,
          refreshToken: sessionData.session.refresh_token || "",
          expiresIn,
          expiresAt,
          user: userData,
        };

        await storeAuthData(authData);
        log.debug(`✓ User data stored locally (OAuth ${label})`);
        return { success: true };
      }

      log.error(`✗ No session found after OAuth success (${label})`);
      return {
        success: false,
        error: "Authentication succeeded but session not established",
      };
    } else if (result.type === "dismiss") {
      log.debug(`User dismissed OAuth browser (${label})`);
      return { success: false, error: "Sign-in cancelled" };
    } else {
      log.error(`OAuth result type (${label}):`, result.type);
      return { success: false, error: "Sign-in failed" };
    }
  } catch (e) {
    const message =
      e instanceof Error ? e.message : `Unable to sign in with ${label}`;
    log.error(`${label} OAuth sign-in error:`, message);
    return { success: false, error: message };
  }
}

export async function signInWithGoogle(): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  return runExclusiveAuthSessionOperation(async () => {

  // Web or Expo Go: Supabase OAuth + browser flow (native Google Sign-In SDK not available in Expo Go).
  if (useWebGoogleSignIn) {
    return signInWithOAuthBrowser();
  }

  // Native dev/production build (not Expo Go): use Google Sign-In SDK + Supabase signInWithIdToken.
  // Dynamic require so Expo Go never loads the native module (avoids TurboModuleRegistry error).
  const googleSignInModule =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@react-native-google-signin/google-signin");
  const { GoogleSignin: GoogleSigninNative, statusCodes: statusCodesNative } =
    googleSignInModule;

  try {
    // Ensure Google Play services / native SDK is available (Android).
    if (Platform.OS === "android") {
      await GoogleSigninNative.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });
    }

    const userInfo = await GoogleSigninNative.signIn();
    if (!isGoogleSignInSuccess(userInfo)) {
      return { success: false, error: "Sign-in cancelled" };
    }
    const idToken = userInfo.data.idToken;

    if (!idToken) {
      log.error("Google Sign-In returned no idToken");
      return {
        success: false,
        error: "Unable to get Google ID token. Please try again.",
      };
    }

    const { data, error } = await supabase!.auth.signInWithIdToken({
      provider: "google",
      token: idToken,
    });

    if (error || !data?.session || !data.session.user) {
      log.error("Supabase signInWithIdToken error:", error);
      return {
        success: false,
        error: error?.message ?? "Could not complete Google sign-in",
      };
    }

    const session = data.session;
    const userData = extractUserData(session.user);
    const expiresIn = session.expires_in || 3600;
    const expiresAt =
      typeof (session as any).expires_at === "number"
        ? (session as any).expires_at * 1000
        : Date.now() + expiresIn * 1000;

    const authData: StoredAuthData = {
      accessToken: session.access_token,
      refreshToken: session.refresh_token || "",
      expiresIn,
      expiresAt,
      user: userData,
    };

    markAuthSessionAuthenticated();
    await storeAuthData(authData);
    log.debug("✓ User data stored locally (native Google)");
    return { success: true };
  } catch (e) {
    if (e && typeof e === "object" && "code" in e) {
      const code = (e as any).code;
      if (code === statusCodesNative.SIGN_IN_CANCELLED) {
        log.debug("Google Sign-In cancelled by user");
        return { success: false, error: "Sign-in cancelled" };
      }
      if (code === statusCodesNative.IN_PROGRESS) {
        log.debug("Google Sign-In already in progress");
        return {
          success: false,
          error: "Sign-in already in progress. Please wait.",
        };
      }
      if (code === statusCodesNative.PLAY_SERVICES_NOT_AVAILABLE) {
        log.error("Google Play services not available");
        return {
          success: false,
          error:
            "Google Play services are not available on this device. Try again later.",
        };
      }
    }

    const message =
      e instanceof Error ? e.message : "Unable to sign in with Google";
    log.error("Google native sign-in error:", message);
    return { success: false, error: message };
  }
  });
}

/**
 * Sign in with Apple — native iOS sheet only (`expo-apple-authentication` + Supabase `signInWithIdToken`).
 * No browser / OAuth redirect flow (Apple on Android uses web; we do not offer it in-app).
 */
export async function signInWithApple(): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  return runExclusiveAuthSessionOperation(async () => {

  if (Platform.OS !== "ios") {
    return {
      success: false,
      error: "Sign in with Apple is only available on the iOS app.",
    };
  }

  if (!Device.isDevice) {
    return {
      success: false,
      error:
        "Sign in with Apple doesn’t run in the iOS Simulator. Use a physical iPhone or iPad, or continue with Google or phone.",
    };
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AppleAuthentication = require("expo-apple-authentication");
    const available = await AppleAuthentication.isAvailableAsync();
    if (!available) {
      return {
        success: false,
        error:
          "Sign in with Apple isn’t available on this device. Check Settings → Apple ID, or try again on a physical iPhone or iPad.",
      };
    }

    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      clientId: "com.cediwise.app",
    });

    const idToken = credential.identityToken;
    if (!idToken) {
      log.error("Apple Sign-In returned no identityToken");
      return {
        success: false,
        error: "Unable to get Apple credentials. Please try again.",
      };
    }

    const { data, error } = await supabase!.auth.signInWithIdToken({
      provider: "apple",
      token: idToken,
    });

    if (error || !data?.session || !data.session.user) {
      log.error("Supabase signInWithIdToken (Apple) error:", error);
      return {
        success: false,
        error: error?.message ?? "Could not complete Apple sign-in",
      };
    }

    const session = data.session;
    let sessionUser = session.user;

    const hasExistingName = !!sessionUser.user_metadata?.full_name;
    if (credential.fullName && !hasExistingName) {
      const fullName = [
        credential.fullName.givenName,
        credential.fullName.familyName,
      ]
        .filter(Boolean)
        .join(" ")
        .trim();
      if (fullName) {
        const { data: updateData, error: updateError } =
          await supabase!.auth.updateUser({
            data: { full_name: fullName },
          });
        if (updateError) {
          log.error("Apple Sign-In: failed to save full_name", updateError);
        } else if (updateData?.user) {
          sessionUser = updateData.user;
        }
      }
    }

    const userData = extractUserData(sessionUser);
    const expiresIn = session.expires_in || 3600;
    const expiresAt =
      typeof (session as any).expires_at === "number"
        ? (session as any).expires_at * 1000
        : Date.now() + expiresIn * 1000;

    const authData: StoredAuthData = {
      accessToken: session.access_token,
      refreshToken: session.refresh_token || "",
      expiresIn,
      expiresAt,
      user: userData,
    };

    markAuthSessionAuthenticated();
    await storeAuthData(authData);
    log.debug("✓ User data stored locally (native Apple)");
    return { success: true };
  } catch (e: unknown) {
    const code =
      e && typeof e === "object" && "code" in e
        ? String((e as { code?: string }).code)
        : "";
    if (code === "ERR_REQUEST_CANCELED" || code === "ERR_CANCELED") {
      log.debug("Apple Sign-In cancelled by user");
      return { success: false, error: "Sign-in cancelled" };
    }
    const raw =
      e instanceof Error ? e.message : "Unable to sign in with Apple";
    log.error("Apple native sign-in error:", raw);
    return { success: false, error: formatAppleAuthorizationError(raw) };
  }
  });
}

/**
 * Permanently delete the signed-in user via Edge Function (service role).
 * Requires `delete-account` function deployed; cascades DB rows tied to `auth.users`.
 */
export async function deleteAccountRemote(): Promise<AuthResult> {
  if (!supabase) return { success: false, error: "App not configured" };
  // const authData = await getStoredAuthData({ allowExpired: true });
  const authData = await refreshStoredSession();
  const token = authData?.accessToken;
  if (!token) {
    return { success: false, error: "Not signed in" };
  }
  try {
    const { data, error } = await supabase.functions.invoke("delete-account", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (error) {
      let msg = error.message ?? "Could not delete account";
      const ctx = (error as { context?: { body?: string } }).context;
      if (ctx?.body) {
        try {
          const parsed = JSON.parse(ctx.body) as { error?: string };
          if (parsed?.error) msg = parsed.error;
        } catch {
          // keep msg
        }
      }
      return { success: false, error: msg };
    }
    const body = data as { ok?: boolean; error?: string } | null;
    if (body && typeof body === "object" && "error" in body && body.error) {
      return { success: false, error: String(body.error) };
    }
    if (!body?.ok) {
      return { success: false, error: "Could not delete account" };
    }
    return { success: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not delete account";
    return { success: false, error: message };
  }
}

/**
 * Phone-only login: verify OTP with Firebase, then exchange Firebase ID token
 * for Supabase session via auth-phone-firebase and store auth data.
 */
export async function verifyOtpAndStore(
  phone: string,
  code: string
): Promise<AuthResult> {
  const signInEpoch = getAuthSessionEpoch();
  if (!isPhoneOtpAvailable()) {
    firebasePhoneConfirmation = null;
    return {
      success: false,
      error: "Phone sign-in ended on 1 February 2027. Continue with Google or Apple, or contact support if you cannot access your account.",
    };
  }
  if (!supabase) return { success: false, error: "App not configured" };
  const confirmation = firebasePhoneConfirmation;
  if (!confirmation) {
    return { success: false, error: "Session expired. Request a new code." };
  }
  if (confirmation.normalizedPhone !== normalizePhoneForFirebase(phone)) {
    return { success: false, error: "This code was requested for a different phone number. Request a new code." };
  }
  if (
    confirmation.authSessionEpoch !== signInEpoch ||
    confirmation.requestGeneration !== firebaseOtpRequestGeneration
  ) {
    clearFirebasePhoneConfirmation(confirmation.requestGeneration);
    return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
  }
  if (firebaseOtpVerificationInFlight) {
    return { success: false, error: "Code verification is already in progress." };
  }
  firebaseOtpVerificationInFlight = true;
  try {
    const credential = await confirmation.confirm(code.trim());
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      clearFirebasePhoneConfirmation(confirmation.requestGeneration);
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }
    if (!isPhoneOtpAvailable()) {
      clearFirebasePhoneConfirmation(confirmation.requestGeneration);
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    clearFirebasePhoneConfirmation(confirmation.requestGeneration);
    const idToken = await credential.user.getIdToken();
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }
    if (!isPhoneOtpAvailable()) {
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    if (!idToken) {
      return { success: false, error: "Could not get sign-in token" };
    }

    return await runExclusiveAuthSessionOperation(async () => {
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }
    if (!isPhoneOtpAvailable()) {
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    const { data: sessionData, error: sessionError } =
      await supabase!.functions.invoke("auth-phone-firebase", {
        body: { id_token: idToken },
      });

    if (!isPhoneOtpAvailable()) {
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }

    if (sessionError) {
      return { success: false, error: sessionError.message };
    }

    const errMsg = sessionData?.error ?? sessionData?.userMessage;
    if (errMsg) {
      return {
        success: false,
        error:
          typeof errMsg === "string" ? errMsg : "Could not complete sign-in",
      };
    }

    if (!sessionData?.token_hash || sessionData?.type !== "magiclink") {
      return { success: false, error: "Could not complete sign-in" };
    }

    // A challenge issued before midnight must not establish a session after cutoff.
    if (!isPhoneOtpAvailable()) {
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }

    const { data: otpData, error: otpErr } = await supabase!.auth.verifyOtp({
      token_hash: sessionData.token_hash,
      type: "magiclink",
    });

    if (!isPhoneOtpAvailable()) {
      invalidateAuthSessionForLogout();
      if (otpData.session) await supabase!.auth.signOut({ scope: "local" });
      return { success: false, error: "Phone sign-in is no longer available. Contact CediWise support for account recovery." };
    }
    if (
      !isAuthSessionEpochCurrent(signInEpoch) ||
      confirmation.requestGeneration !== firebaseOtpRequestGeneration
    ) {
      invalidateAuthSessionForLogout();
      if (otpData.session) await supabase!.auth.signOut({ scope: "local" });
      return { success: false, error: "Sign-in was interrupted by an account change. Request a new code and try again." };
    }

    if (otpErr || !otpData.session) {
      return {
        success: false,
        error: otpErr?.message ?? "Invalid or expired session",
      };
    }
    markAuthSessionAuthenticated();

    const userData = extractUserData(otpData.session.user);
    const expiresIn = otpData.session.expires_in || 3600;
    const expiresAt =
      typeof (otpData.session as any).expires_at === "number"
        ? (otpData.session as any).expires_at * 1000
        : Date.now() + expiresIn * 1000;
    const authData: StoredAuthData = {
      accessToken: otpData.session.access_token,
      refreshToken: otpData.session.refresh_token || "",
      expiresIn,
      expiresAt,
      user: userData,
    };
    const stored = await persistAuthAndVerifyInternal(authData);
    return { success: true, stored };
    });
  } catch (e) {
    clearFirebasePhoneConfirmation(confirmation.requestGeneration);
    const message = e instanceof Error ? e.message : "Unable to verify code";
    if (typeof message === "string" && /invalid|expired|wrong/i.test(message)) {
      return { success: false, error: "Invalid or expired code" };
    }
    return { success: false, error: message };
  } finally {
    firebaseOtpVerificationInFlight = false;
  }
}
