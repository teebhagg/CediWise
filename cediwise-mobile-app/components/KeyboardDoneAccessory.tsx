import { InputAccessoryView, Keyboard, Platform, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

export function KeyboardDoneAccessory({ accessoryId }: { accessoryId: string }) {
  if (Platform.OS !== "ios") return null;

  return (
    <InputAccessoryView nativeID={accessoryId}>
      <View
        style={{
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderTopWidth: 1,
          borderTopColor: "rgba(255,255,255,0.10)",
          backgroundColor: "rgba(0,0,0,0.92)",
          flexDirection: "row",
          justifyContent: "flex-end",
        }}
      >
        <Pressable
          onPress={() => Keyboard.dismiss()}
          accessibilityRole="button"
          accessibilityLabel="Dismiss keyboard"
          style={({ pressed }) => ({
            minHeight: 44,
            minWidth: 72,
            paddingHorizontal: 16,
            borderRadius: 999,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed ? "rgba(34,197,94,0.22)" : "rgba(34,197,94,0.14)",
            borderWidth: 1,
            borderColor: "rgba(34,197,94,0.35)",
          })}
        >
          <Text style={{ color: "#E2E8F0", fontFamily: "Figtree-Medium" }}>Done</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

