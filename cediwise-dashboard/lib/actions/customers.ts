"use server";

import { listUsersWithProfiles } from "@/lib/actions/users";
import { getEmailContact, getPrimaryContact } from "@/lib/utils/users";

export type CustomerMatch = {
  id: string;
  name: string | null;
  /** What to show under the name. */
  contact: string;
  /** Null when the customer cannot be emailed. */
  email: string | null;
  phone: string | null;
  plan: string;
};

const MIN_SEARCH = 3;
const MAX_MATCHES = 8;

/** For the quick-action search. Returns contact details only, never profile or income data. */
export async function findCustomers(search: string): Promise<CustomerMatch[]> {
  const query = typeof search === "string" ? search.trim().slice(0, 160) : "";
  if (query.length < MIN_SEARCH) return [];
  // listUsersWithProfiles verifies the administrator before reading anything.
  const { users } = await listUsersWithProfiles(10, { search: query });
  return users.slice(0, MAX_MATCHES).map((user) => ({
    id: user.id,
    name: user.name,
    contact: getPrimaryContact(user.email, user.phone).primary,
    email: getEmailContact(user),
    phone: user.phone,
    plan: user.subscription?.tier ?? "free",
  }));
}
