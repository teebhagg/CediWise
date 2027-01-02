"use client";

import { EmailComposerDialog } from "@/components/emails/email-composer-dialog";
import { SmsComposerDialog } from "@/components/sms/sms-composer-dialog";
import { OpenCaseDialog } from "@/components/support/open-case-dialog";
import { CommandCenter } from "./command-center";
import { useQuickActions } from "./store";

/** Mounted once in the shell, so these dialogs can be opened from any page. */
export function QuickActionHost() {
  const active = useQuickActions((state) => state.active);
  const finish = useQuickActions((state) => state.finish);
  const customer = active?.target.customer ?? null;
  const message = active?.target.message ?? undefined;
  const onOpenChange = (open: boolean) => {
    if (!open) finish();
  };

  return (
    <>
      <CommandCenter />
      {active?.action === "case" ? <OpenCaseDialog key={active.id} target={active.target} onClose={finish} /> : null}
      {active?.action === "email" ? (
        <EmailComposerDialog
          key={active.id}
          open
          onOpenChange={onOpenChange}
          audienceType="single"
          source={customer ? "user_profile" : "emails_section"}
          recipients={customer?.email ? [{ userId: customer.id, email: customer.email, name: customer.name ?? undefined }] : []}
          lockedRecipients={!!customer}
          initialTemplate={message}
          title={customer ? `Email ${customer.name ?? "customer"}` : "Compose email"}
          description="They receive it in the CediWise email design."
        />
      ) : null}
      {active?.action === "sms" && customer?.phone ? (
        <SmsComposerDialog
          key={active.id}
          open
          onOpenChange={onOpenChange}
          audienceType="single"
          source="user_profile"
          initialTemplate={message}
          recipients={[{ userId: customer.id, phone: customer.phone, name: customer.name ?? undefined }]}
          title={`Text ${customer.name ?? "customer"}`}
          description="Sent straight away as an SMS."
        />
      ) : null}
    </>
  );
}
