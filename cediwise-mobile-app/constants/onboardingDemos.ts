import {
  BriefcaseBusiness,
  Calculator,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

export type DemoSlide = {
  source: number;
  icon: LucideIcon;
  title: string;
  caption: string;
};

export const ONBOARDING_DEMO_SLIDES: DemoSlide[] = [
  {
    source: require("../assets/videos/onboarding/smart-budget-snippet.mp4"),
    icon: Wallet,
    title: "Budget from payday",
    caption: "Split your pay into Needs, Wants and Savings.",
  },
  {
    source: require("../assets/videos/onboarding/tax-calculator-snippet.mp4"),
    icon: Calculator,
    title: "Check your take-home pay",
    caption: "See estimated PAYE, SSNIT and net salary.",
  },
  {
    source: require("../assets/videos/onboarding/sme-snippet.mp4"),
    icon: BriefcaseBusiness,
    title: "Run your business books",
    caption: "Record sales and expenses, and track VAT.",
  },
];
