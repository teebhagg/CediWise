import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import Markdown from "@ronradtke/react-native-markdown-display";
import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useAuthSunsetPhase } from "@/hooks/useAuthSunsetPhase";

const privacyContent = (showOtpSunset: boolean) => `
# Privacy Policy for CediWise
Last updated: **December 30, 2026**

**1. Introduction**
CediWise (“we”, “us”, “our”) provides a salary calculator, budgeting, SME ledger, and financial literacy tools via web and mobile applications (the “Services”). This Privacy Policy describes what personal information we collect, how we use it, with whom we share it, and your rights. By using our Services you agree to the terms below.

**2. Controller & Contact**
Data controller: CediWise
Contact: **privacy@cediwise.app**

**3. What we collect**
* **Account & identity data:** email address, phone number (used for OTP sign-in${showOtpSunset ? " through 31 January 2027" : ""}), name, and Google or Apple account identifiers when you use or connect those providers.${showOtpSunset ? " Phone OTP sign-in is scheduled to end on 1 February 2027." : ""}
* **Financial & usage data:** salary inputs, budgets, SME ledger entries, transactions users input into the app (this data is stored to provide the service).
* **AI assistance (on by default):** you can turn it off at any time in Profile → AI and memory. While it is on, the financial context needed for an AI request and your submitted chat text may be sent to Groq for a response. This includes background AI budget nudges and weekly reminders when those notifications are enabled. CediWise AI chat history and chat summaries are retained for up to 90 days. Facts and preferences you tell the AI about yourself are remembered until you remove them, clear AI memory, turn AI off or delete your account. Groq may access or retain inference data for reliability and abuse monitoring for up to 30 days.
* **Device & technical data:** device model, OS version, app version, IP address, crash reports. (Collected for troubleshooting and analytics.)
* **Analytics & telemetry:** we collect analytics data (via Firebase Analytics) to understand usage patterns and improve the app.
* **Communications:** emails you send to us, newsletter sign-ups (email), and responses to support requests.
* **Optional MoMo SMS import (opt-in):** Android permissions let CediWise read or receive SMS on this device. CediWise filters for MTN MoMo, Telecel Cash, and AT Money alerts on-device. Matching message text, sender, time, and parsed transaction details may be sent to CediWise's API hosted by Vercel and processed or stored by Supabase to identify, deduplicate, and add budget transactions. Import logs containing message text are retained for up to 180 days. Unrelated SMS are not sent. You may also paste a single MoMo SMS manually. On iOS, similar import may use Apple Shortcuts you configure (optional, when available).

**4. MoMo SMS auto-tracking (optional)**
This feature is **off by default** and requires your explicit consent in the app.
* **On-device:** the Android permission allows access to SMS on this device; CediWise filters for MoMo alert senders and patterns before sending anything.
* **Sent to CediWise:** matching SMS body, sender ID, received time, and parsed fields (amount, counterparty, reference where available) may be sent to our Vercel-hosted API and processed or stored by Supabase to identify transactions, prevent duplicates, and create budget entries.
* **Not sent:** unrelated SMS, contacts, call logs, or monitoring beyond MoMo-style filters you enable.
* **Retention and processors:** import logs containing SMS text are retained for up to 180 days. Vercel hosts the API and Supabase processes and stores import data.
* **Accuracy:** parsing may miss or misclassify messages; review imported entries and correct them when needed.
* **Disable anytime:** turn off tracking in Profile settings and revoke SMS permissions in your device settings. On iOS, also disable or delete the Message automation in the Shortcuts app, otherwise it can keep opening CediWise for matching messages.

**5. Legal bases**
* Performance of a contract (service delivery) — account and financial data.
* Legitimate interests — security, product improvement, analytics.
* Consent — marketing emails and newsletters.
* Consent — optional MoMo SMS import and related device permissions (withdraw by disabling the feature).
* Consent — AI processing of financial context by Groq is on by default (withdraw at any time in Profile → AI and memory).

**6. How we use your data**
* Provide, operate, and maintain the Services.
* Authenticate you (OTP via SMS, Google Sign-In).
* Improve and personalize the Services (analytics).
* Communicate about account, support, updates, or legal notices.
* Detect and prevent fraud and misuse.
* Parse optional MoMo SMS you provide (automatically or by paste) to suggest or create budget transactions.

**7. Third parties & processors**
We use trusted third-party providers to operate the Services. Primary providers include: **Supabase** (database/auth), **Firebase** (analytics), **Google** (Google Sign-In), **Arkesel** (SMS OTP), **Groq** (AI assistance, on by default, inference), **Vercel/GitHub** (hosting/releases).

**8. Data retention**
We retain personal data only as long as necessary to provide the Services, comply with legal obligations, resolve disputes, and enforce agreements. Financial entries and user content are retained until you delete them or close your account, except where backups or legal holds apply.

**MoMo SMS import logs:** raw SMS text and import metadata used for troubleshooting and deduplication are kept for up to **180 days**, then deleted. Budget transactions created from imports are kept like other transactions until you delete them or close your account.

**AI assistance data:** while AI assistance is on, CediWise retains AI chat history, chat summaries, scheduled AI reminders, and AI usage records for up to **90 days**. Facts and preferences you tell the AI about yourself (its memory) are kept until you remove them, clear all memory in Profile → AI and memory, turn AI off or delete your account. If you withdraw consent, stored AI chat history, memory, scheduled reminders, cached analysis, and daily AI usage records are deleted; identifying links are removed from retained AI cost records. The month-to-date AI provider-cost total may remain linked to your account through the end of the current calendar month to enforce the monthly usage ceiling, then is deleted. A minimal record of the consent choice and policy version is kept until account deletion. Groq may access or retain inference inputs and outputs for reliability and abuse monitoring for up to **30 days**.

**9. Your rights**
You have rights to request: access to your personal data, correction, deletion (right to be forgotten), portability, restriction of processing, and to object to processing where applicable. To exercise these rights, contact **privacy@cediwise.app**.

**10. Security**
We use industry-standard measures (encryption in transit, secure storage, least privilege access) to protect data. However, no internet transmission is 100% secure.

**11. Changes**
We may update this policy; we will post the date of the latest revision and, if material, notify users.
`;

const markdownStyles = {
  body: { color: "#e2e8f0", fontSize: 16, lineHeight: 26 },
  heading1: {
    color: "#f1f5f9",
    fontSize: 24,
    fontFamily: "Figtree-Bold",
    marginTop: 20,
    marginBottom: 10,
  },
  heading2: {
    color: "#f1f5f9",
    fontSize: 20,
    fontFamily: "Figtree-Bold",
    marginTop: 16,
    marginBottom: 8,
  },
  paragraph: { marginBottom: 16, fontFamily: "Figtree-Regular" },
  strong: { fontFamily: "Figtree-Bold", color: "#f1f5f9" },
  bullet_list: { marginBottom: 16 },
  list_item: {
    marginBottom: 8,
    color: "#e2e8f0",
    fontFamily: "Figtree-Regular",
  },
  bullet_list_icon: { color: "#10b981", marginRight: 8 },
};

export default function PrivacyScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const insets = useSafeAreaInsets();
  const showOtpSunset = useAuthSunsetPhase() !== "before-announcement";
  return (
    <View style={styles.root}>
      <StandardHeader
        title="Privacy Policy"
        leading={<BackButton />}
        centered
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: getStandardHeaderBodyOffsetTop(insets.top) },
        ]} {...headerScrollIndicator}>
        <Markdown style={markdownStyles}>{privacyContent(showOtpSunset)}</Markdown>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  navTitle: {
    fontSize: 18,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
});
