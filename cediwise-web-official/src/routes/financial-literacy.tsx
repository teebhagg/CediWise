import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { createPageHead } from '@/lib/seo'
import { Book04Icon } from '@hugeicons/core-free-icons'
import { createFileRoute } from '@tanstack/react-router'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/financial-literacy')({
  component: FinancialLiteracyPage,
  head: () =>
    createPageHead({
      path: '/financial-literacy',
      extraLinks: markdownAlternateLinks('/financial-literacy'),
      title: 'Free financial lessons for Ghana',
      description:
        'Read free lessons on budgeting, MoMo, saving, tax, and common scams. Each lesson uses examples from everyday money life in Ghana.',
    }),
})

const highlights = [
  {
    title: 'Short lessons',
    description:
      'Most lessons take 10 to 15 minutes to read.',
  },
  {
    title: 'Ghanaian money topics',
    description:
      'MTN MoMo, Telecel Cash, Treasury Bills, GSE, local banks, PAYE, SSNIT.',
  },
  {
    title: 'Glossary',
    description:
      'Terms such as PAYE, SSNIT, and Treasury Bills are explained in the app glossary.',
  },
  {
    title: 'Quizzes and calculators',
    description:
      'Lessons come with quiz questions, and some open a calculator such as the budget builder.',
  },
  {
    title: 'More lessons over time',
    description:
      'New lessons added over time. Budgeting, saving, fraud, investing basics.',
  },
  {
    title: 'Free',
    description:
      'All lessons are free in the app.',
  },
]

function FinancialLiteracyPage() {
  return (
    <FeatureInsightLayout
      title="Learn about everyday money."
      tagline="Lessons"
      description="Short lessons on budgeting, savings, MoMo, tax, and fraud, with examples for people in Ghana."
      icon={Book04Icon}
      iconBgColor="bg-orange-500/30"
      image="/assets/ios/img-3.webp"
      highlights={highlights}
    >
      <h2>What the lessons cover</h2>
      <p>
        The CediWise app includes short lessons on mobile money, salary deductions, saving in cedis,
        and avoiding scams. Choose a topic and read at your own pace.
      </p>

      <h2>What you will learn</h2>
      <p>
        <strong>Budgeting.</strong> How to build a first monthly plan, track spending, and adapt the
        50/30/20 rule for Ghanaian incomes.
      </p>
      <p>
        <strong>Savings.</strong> Emergency funds, bank savings vs Treasury Bills, why a buffer matters
        before you invest.
      </p>
      <p>
        <strong>Mobile money.</strong> How MoMo works, typical fees, daily limits, and how to avoid
        paying more than you need to.
      </p>
      <p>
        <strong>Fraud and account safety.</strong> Common scams, phishing, fake investment pitches,
        and ways to protect your MoMo PIN.
      </p>

      <h2>How it fits the app</h2>
      <p>
        Read about PAYE, then open the salary calculator. Learn about business records and VAT, then
        explore the SME Ledger.
      </p>
    </FeatureInsightLayout>
  )
}
