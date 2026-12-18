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

/** Android-only external picker controller. */
export function NativeDatePickerController(_: NativeDatePickerControllerProps) {
  return null;
}
