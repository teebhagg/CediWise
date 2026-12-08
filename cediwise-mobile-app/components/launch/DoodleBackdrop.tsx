import { Image } from "expo-image";
import React from "react";
import { StyleSheet, View } from "react-native";

const DOODLES = require("../../assets/images/auth-login-doodles.png");

/** Branded doodle wallpaper. Render first inside the screen's root view. */
export function DoodleBackdrop() {
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image source={DOODLES} style={StyleSheet.absoluteFill} contentFit="cover" />
      <View style={[StyleSheet.absoluteFill, styles.scrim]} />
    </View>
  );
}

const styles = StyleSheet.create({
  /** Darkens the doodles so text and controls stand clear of them. */
  scrim: { backgroundColor: "rgba(0, 0, 0, 0.3)" },
});
