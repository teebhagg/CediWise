import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useEffect, useRef } from "react";

type NativeDatePickerControllerProps = {
  visible: boolean;
  valueTimestamp: number;
  minimumTimestamp?: number;
  maximumTimestamp?: number;
  mode?: "date" | "time";
  onChange: (date: Date) => void;
  onDismiss: () => void;
  onError?: (error: unknown) => void;
};

/**
 * Owns Android's system picker outside any app Dialog/Portal. Android presents
 * the picker as its own dialog, so the parent sheet must finish dismissing first.
 */
export function NativeDatePickerController({
  visible,
  valueTimestamp,
  minimumTimestamp,
  maximumTimestamp,
  mode = "date",
  onChange,
  onDismiss,
  onError,
}: NativeDatePickerControllerProps) {
  const onChangeRef = useRef(onChange);
  const onDismissRef = useRef(onDismiss);
  const onErrorRef = useRef(onError);
  const didOpenRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
    onDismissRef.current = onDismiss;
    onErrorRef.current = onError;
  }, [onChange, onDismiss, onError]);

  useEffect(() => {
    if (!visible) {
      didOpenRef.current = false;
      return;
    }
    if (didOpenRef.current) return;

    const timer = setTimeout(() => {
      didOpenRef.current = true;
      try {
        DateTimePickerAndroid.open({
          value: new Date(valueTimestamp),
          mode,
          display: mode === "time" ? "clock" : "calendar",
          is24Hour: false,
          minimumDate:
            minimumTimestamp == null ? undefined : new Date(minimumTimestamp),
          maximumDate:
            maximumTimestamp == null ? undefined : new Date(maximumTimestamp),
          onChange: (event, selectedDate) => {
            if (event.type === "set" && selectedDate) {
              onChangeRef.current(selectedDate);
            }
            onDismissRef.current();
          },
          onError: (error) => {
            onErrorRef.current?.(error);
            onDismissRef.current();
          },
        });
      } catch (error) {
        onErrorRef.current?.(error);
        onDismissRef.current();
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    visible,
    valueTimestamp,
    minimumTimestamp,
    maximumTimestamp,
    mode,
    onChange,
    onDismiss,
    onError,
  ]);

  return null;
}
