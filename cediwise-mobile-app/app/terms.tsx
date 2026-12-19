import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { Stack } from "expo-router";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import Markdown from "@ronradtke/react-native-markdown-display";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

const termsContent = `
# Terms of Service for CediWise
Effective date: **July 5, 2026**

**1. Acceptance**
By using the CediWise website or mobile app (“Services”) you accept these Terms. If you do not agree, do not use the Services.

**2. Services & eligibility**
CediWise provides budgeting, salary, SME ledger, financial literacy tools, and optional Mobile Money (MoMo) SMS expense import for users in Ghana. MoMo import is available on supported mobile devices when you opt in (Android first; iOS may use Apple Shortcuts when available). You must be at least 13 to use the Services (or have parental permission). We may refuse service to anyone.

**3. Account registration**
You are responsible for providing accurate info and maintaining the security of your account. We may suspend accounts that violate policies.

**4. User content & licenses**
You retain ownership of the content you upload. By uploading content, you grant CediWise a worldwide, non-exclusive, royalty-free license to host, copy, and display it as needed to operate the Services.

**5. Optional MoMo SMS import**
If you enable MoMo SMS import, you agree that:
* The feature is **opt-in only**. You voluntarily grant any device permissions required (e.g. SMS read on Android).
* You must use a phone and account that legitimately receive your MoMo payment alerts.
* We do **not** guarantee complete, timely, or accurate capture of every MoMo transaction. Import is an aid to budgeting, not a substitute for your MoMo wallet history, bank records, or official statements.
* You are responsible for reviewing imported entries and correcting or deleting inaccurate ones.
* You must not share import credentials (e.g. webhook keys), misuse the import API, or attempt to import SMS belonging to another person.

**6. Payments, subscriptions & refunds**
CediWise offers a free tier and paid subscriptions processed through **Paystack**. All prices are in **Ghana cedis (GHS)** unless stated otherwise.

**Plans & pricing**
* **Free:** GHS 0 — salary and tax calculator tools.
* **Smart Budget:** GHS 15/month or GHS 39/quarter — budgeting, debt tracking, and spending insights.
* **SME Ledger:** GHS 25/month or GHS 65/quarter — business ledger, VAT tracking, and related tools.

We may offer promotional or annual pricing from time to time. Current prices are shown in the app at checkout.

**Free trial**
Smart Budget and SME Ledger include a **30-day free trial** for eligible new subscribers through 19 December 2026. The trial changes to 15 days on 20 December 2026. When the trial ends, you must subscribe to keep premium access unless you cancel or downgrade before the trial period expires. Trial end dates already issued to subscribers remain unchanged.

**Billing & payment methods**
* Payments are processed by Paystack. We accept **debit/credit card** and **Mobile Money (MoMo)** where supported.
* MoMo payments may require approval on your phone and can take longer to confirm than card payments.
* You authorize us (via Paystack) to charge the payment method you select for the plan and billing cycle you choose.
* Failed renewals may enter a grace period before premium access is removed; we may send reminders by email or SMS.

**Cancellation**
You may **cancel anytime** from the app (Profile → subscription / manage plan). Cancellation typically takes effect at the **end of your current billing period**, and you retain access until then. After cancellation, your account may revert to the free tier.

**Refunds**
Subscription fees are generally **non-refundable**, except where required by applicable law or where we explicitly agree in writing. If you believe you were charged in error, contact **legal@cediwise.app** promptly.

**Price & plan changes**
We may change plan features or prices. Material price increases will be communicated in advance where required.

**7. Prohibited conduct**
Do not misuse the Services (e.g., attempt unauthorized access, submit illegal content, provide false info, abuse MoMo import endpoints or credentials). Breach may result in termination.

**8. Intellectual property**
All intellectual property in the Services (UI, code, trademarks) belongs to CediWise or its licensors. Except for content you post, you may not copy or use our IP without permission.

**9. Disclaimer — Not financial advice**
The Services provide informational tools only. Nothing in the app constitutes financial, tax, or legal advice. Auto-imported MoMo amounts and categories are parsed automatically and may be wrong. Consult a professional before making financial decisions.

**10. Warranties & limitation of liability**
Service provided “AS IS”. To the maximum extent permitted, CediWise disclaims all warranties. We are not liable for indirect, incidental, or consequential damages, including losses arising from missed, duplicate, or incorrect MoMo imports.

**11. Governing law & dispute resolution**
These Terms are governed by the laws of Ghana. Disputes shall be resolved in Ghanaian courts.

**12. Contact**
For legal notices: **legal@cediwise.app**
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

export default function TermsScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Terms of Service", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal", headerShown: true }} /> : <StandardHeader
        title="Terms of Service"
        leading={<BackButton />}
        centered
      />}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: usesIOS26NativeHeader() ? 16 : getStandardHeaderBodyOffsetTop(insets.top) },
        ]} {...headerScrollIndicator}>
        <Markdown style={markdownStyles}>{termsContent}</Markdown>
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
