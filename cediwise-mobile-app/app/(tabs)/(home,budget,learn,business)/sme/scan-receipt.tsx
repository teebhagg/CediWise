import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { PAYMENT_METHOD_LABELS, type PaymentMethod, type TransactionType } from "@/types/sme";
import { recognizeSMEReceipt } from "@/utils/smeReceiptOcr";
import { parseSMEAmountText } from "@/utils/smeMoMoTextImport";
import { findSMEReceiptDuplicate } from "@/utils/smeReceiptDuplicate";
import { calculateVAT } from "@/utils/vatEngine";
import type { ImagePickerAsset } from "expo-image-picker";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { toUserFacingMessage } from '@/utils/plainErrorMessage';

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "momo", "bank", "card", "cheque", "other"];

export default function ScanReceiptScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { categories, transactions } = useSmeLedger();
  const pendingDrafts = useSMELedgerStore((state) => state.draftBatchTransactions);
  const scanGeneration = useRef(0);
  const [image, setImage] = useState<ImagePickerAsset | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [isReviewing, setIsReviewing] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState<TransactionType | null>(null);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [vatApplicable, setVatApplicable] = useState<boolean | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const choices = type ? categories.filter((category) => category.type === type) : [];
  const selectedCategory = choices.find((choice) => choice.name === category)?.name ?? "";
  const amount = parseSMEAmountText(amountText);
  const validDate = isValidDate(date);
  const possibleDuplicate = type
    ? findSMEReceiptDuplicate(transactions, pendingDrafts, { type, amount, description, date })
    : null;

  const chooseImage = async (camera: boolean) => {
    setError("");
    try {
      // Expo Router evaluates route modules at app startup. Load the native
      // picker only when this optional scanner is opened so an older dev client
      // without ExpoImagePicker doesn't block unrelated app routes.
      const imagePicker = await import("expo-image-picker");
      const result = camera
        ? await imagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7, exif: false })
        : await imagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, exif: false });
      if (!result.canceled) {
        scanGeneration.current += 1;
        setImage(result.assets[0]);
        setOcrText("");
        setIsReviewing(false);
        setError("");
        setType(null);
        setCategory("");
        setDescription("");
        setAmountText("");
        setDate(new Date().toISOString().slice(0, 10));
        setVatApplicable(null);
        setPaymentMethod(null);
      }
    } catch {
      setError("We couldn't open the camera or photo library. Update CediWise if this keeps happening.");
    }
  };

  const scan = () => {
    if (!image) return;
    Alert.alert(
      "Send receipt to OCR.space?",
      "The image will be sent to OCR.space for text extraction. OCR.space says uploaded documents are deleted after processing and API request IP addresses are kept for one month. CediWise will not store the image. Each scan attempt, including a failed one, counts toward your scan limit. Continue only if you agree.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send and scan",
          onPress: () => void runOCR(),
        },
      ],
    );
  };

  const runOCR = async () => {
    if (!image) return;
    const selectedImage = image;
    const requestGeneration = ++scanGeneration.current;
    setIsScanning(true);
    setError("");
    try {
      const text = await recognizeSMEReceipt({
        uri: selectedImage.uri,
        name: selectedImage.fileName ?? "receipt",
        mimeType: selectedImage.mimeType ?? "image/jpeg",
      }, true);
      if (requestGeneration !== scanGeneration.current) return;
      setOcrText(text);
      setIsReviewing(true);
      setDescription(guessMerchant(text));
    } catch (cause) {
      if (requestGeneration !== scanGeneration.current) return;
      setError(toUserFacingMessage(cause, "Receipt scan failed. Enter the transaction manually."));
    } finally {
      if (requestGeneration === scanGeneration.current) setIsScanning(false);
    }
  };

  const continueToBatch = () => {
    if (!type || !amount || amount <= 0 || !description.trim() || !validDate || !selectedCategory || vatApplicable === null) return;
    const draft = {
      type,
      amount,
      description: description.trim(),
      category: selectedCategory,
      transactionDate: date,
      paymentMethod,
      vatApplicable,
      vatAmount: calculateVAT(amount, vatApplicable),
      notes: ocrText
        ? "Draft created from OCR.Space. Verify the reviewed fields against the original receipt."
        : "Manually entered from a receipt image. Verify details against the original receipt.",
    };
    useSMELedgerStore.getState().addToDraftBatch(draft);
    router.replace("/sme/batch-transaction");
  };

  return (
    <View style={styles.root}>
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Scan receipt", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} /> : <StandardHeader title="Scan receipt" leading={<BackButton />} centered />}
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + DEFAULT_STANDARD_HEIGHT + 16, paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <Text style={styles.heading}>Scan a receipt</Text>
        <Text style={styles.body}>Choose or take a photo, then review every field. No transaction is saved until you confirm it in the next step.</Text>
        <View style={styles.actions}>
          <PrimaryButton disabled={isScanning} onPress={() => void chooseImage(false)} accessibilityLabel="Choose receipt photo">Choose photo</PrimaryButton>
          <PrimaryButton disabled={isScanning} onPress={() => void chooseImage(true)} accessibilityLabel="Take receipt photo">Take photo</PrimaryButton>
        </View>
        {image ? <Image accessibilityLabel="Selected receipt preview" source={{ uri: image.uri }} style={styles.image} resizeMode="contain" /> : null}
        {image ? <PrimaryButton loading={isScanning} disabled={isScanning} onPress={scan} accessibilityLabel="Send selected receipt to OCR.space for scanning">Scan with OCR.space</PrimaryButton> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {image && !isReviewing ? <PrimaryButton disabled={isScanning} onPress={() => setIsReviewing(true)} accessibilityLabel="Enter receipt transaction manually">Enter details manually</PrimaryButton> : null}
        {isReviewing ? (
          <>
            <Text style={styles.heading}>Review extracted text</Text>
            <TextInput accessibilityLabel="OCR extracted receipt text" value={ocrText} onChangeText={setOcrText} multiline textAlignVertical="top" style={[styles.field, styles.ocrText]} />
            <Text style={styles.body}>Check the receipt and enter the transaction details below. Text extraction can be wrong.</Text>
            <View style={styles.actions}>
              {(["expense", "income"] as const).map((value) => (
                <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: type === value }} onPress={() => { setType(value); setCategory(""); }} style={[styles.typeButton, type === value && styles.typeSelected]}>
                  <Text style={styles.body}>{value === "expense" ? "Expense" : "Income"}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput accessibilityLabel="Transaction description" value={description} onChangeText={setDescription} placeholder="Merchant or transaction details" placeholderTextColor="#64748B" style={styles.field} />
            <TextInput accessibilityLabel="Amount in Ghana cedis" value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" placeholder="Amount in GHS" placeholderTextColor="#64748B" style={styles.field} />
            <TextInput accessibilityLabel="Transaction date" value={date} onChangeText={setDate} autoCapitalize="none" placeholder="YYYY-MM-DD" placeholderTextColor="#64748B" style={styles.field} />
            {possibleDuplicate ? <Text accessibilityRole="alert" style={styles.error}>Possible duplicate: {possibleDuplicate.description} has the same direction, amount and date in your {possibleDuplicate.source === "ledger" ? "ledger" : "pending drafts"}. Review it before continuing.</Text> : null}
            <View style={styles.actions}>
              <Text style={styles.body}>Category: {selectedCategory || "Choose a category"}</Text>
              {choices.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={selectedCategory ? `Change category. Current category ${selectedCategory}` : "Choose transaction category"} onPress={() => {
                const index = choices.findIndex((choice) => choice.name === selectedCategory);
                setCategory(choices[(index + 1) % choices.length]?.name ?? "");
              }}><Text style={styles.link}>{selectedCategory ? "Change" : "Choose"}</Text></Pressable> : null}
            </View>
            <Text style={styles.body}>Payment method (optional)</Text>
            <View style={styles.paymentMethods}>
              {PAYMENT_METHODS.map((method) => (
                <Pressable
                  key={method}
                  accessibilityRole="button"
                  accessibilityState={{ selected: paymentMethod === method }}
                  accessibilityLabel={`${PAYMENT_METHOD_LABELS[method]}${paymentMethod === method ? ", selected" : ""}`}
                  onPress={() => setPaymentMethod(paymentMethod === method ? null : method)}
                  style={[styles.paymentMethod, paymentMethod === method && styles.typeSelected]}
                >
                  <Text style={styles.body}>{PAYMENT_METHOD_LABELS[method]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.body}>Is VAT applicable to this transaction?</Text>
            <View style={styles.actions}>
              {([false, true] as const).map((value) => (
                <Pressable key={String(value)} accessibilityRole="button" accessibilityState={{ selected: vatApplicable === value }} onPress={() => setVatApplicable(value)} style={[styles.typeButton, vatApplicable === value && styles.typeSelected]}>
                  <Text style={styles.body}>{value ? "Yes" : "No"}</Text>
                </Pressable>
              ))}
            </View>
        <PrimaryButton disabled={!type || !amount || amount <= 0 || !description.trim() || !validDate || !selectedCategory || vatApplicable === null} onPress={continueToBatch} accessibilityLabel="Add receipt to batch review">Add to batch review</PrimaryButton>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function guessMerchant(text: string): string {
  return text.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 2 && !/\b(total|amount|cash|change|tax|vat|receipt|invoice)\b/i.test(line))?.slice(0, 100) ?? "";
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  content: { paddingHorizontal: 20, gap: 16 },
  heading: { color: "#F8FAFC", fontSize: 22, fontWeight: "700" },
  body: { color: "#CBD5E1", fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  paymentMethods: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  paymentMethod: { borderWidth: 1, borderColor: "#334155", borderRadius: 10, padding: 10, width: "31%", alignItems: "center", minHeight: 44, justifyContent: "center" },
  image: { height: 260, width: "100%", backgroundColor: "#0F172A", borderRadius: 12 },
  field: { borderWidth: 1, borderColor: "#334155", borderRadius: 10, color: "#F8FAFC", fontSize: 15, padding: 12, minHeight: 48, backgroundColor: "#0F172A" },
  ocrText: { minHeight: 160, lineHeight: 21 },
  error: { color: "#FDA4AF", fontSize: 14 },
  typeButton: { borderWidth: 1, borderColor: "#334155", borderRadius: 10, padding: 12, flex: 1, alignItems: "center", minHeight: 48, justifyContent: "center" },
  typeSelected: { borderColor: "#6EE7B7", backgroundColor: "#064E3B" },
  link: { color: "#6EE7B7", fontSize: 14, fontWeight: "600" },
});
