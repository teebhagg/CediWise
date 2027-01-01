import { StyleSheet } from "react-native";

/** Text and spacing shared by the money project screens. */
export const projectStyles = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 35, fontFamily: "Figtree-Bold", color: "#F1F5F9" },
  body: { fontSize: 16, lineHeight: 24, fontFamily: "Figtree-Regular", color: "#CBD5E1" },
  strong: { fontFamily: "Figtree-Bold", color: "#F1F5F9" },
  small: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Regular", color: "#94A3B8" },
  error: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Medium", color: "#F87171" },
  amount: { fontSize: 44, lineHeight: 52, fontFamily: "Figtree-Bold", color: "#F1F5F9", fontVariant: ["tabular-nums"] },
  link: { fontSize: 16, lineHeight: 24, fontFamily: "Figtree-Medium", color: "#34D399" },
  linkRow: { minHeight: 48, justifyContent: "center" },
  heading: { fontSize: 19, lineHeight: 25, fontFamily: "Figtree-Bold", color: "#F1F5F9" },
});
