import { Badge } from "@/components/ui/badge";
import type { InboundEmail } from "@/lib/support-cases/inbox";

/** Customer text is shown as plain text only; the original HTML is never stored. */
export function InboundWarnings({ email }: { email: InboundEmail }) {
  return (
    <>
      {email.is_automatic ? <Badge variant="outline">Automatic reply</Badge> : null}
      {email.from_other_address ? <Badge variant="destructive">Sent from a different address</Badge> : null}
      {!email.sender_verified ? <Badge variant="destructive">Sender not verified</Badge> : null}
    </>
  );
}

export function InboundAttachments({ email }: { email: InboundEmail }) {
  if (email.attachments.length === 0) return null;
  return (
    <p className="mt-2 break-words text-xs text-muted-foreground">
      Attachments (open them in Resend): {email.attachments.map((item) => item.filename).join(", ")}
    </p>
  );
}
