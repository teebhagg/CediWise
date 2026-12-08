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

export function NativeDatePickerController(_: NativeDatePickerControllerProps) {
  return null;
}
