import { ExpenseCategoryDropdown } from '@/components/features/expenses/ExpenseCategoryDropdown';

export type PaymentMethodOption = { id: string; label: string };

export type PaymentMethodSelectProps = {
  accessibilityLabel: string;
  value: string | null;
  placeholder: string;
  options: PaymentMethodOption[];
  onSelect: (id: string) => void;
};

/** Android: Expo UI's native Material dropdown. */
export function PaymentMethodSelect(props: PaymentMethodSelectProps) {
  return <ExpenseCategoryDropdown {...props} />;
}
