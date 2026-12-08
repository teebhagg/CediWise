import { TrendingDown } from '@hugeicons/core-free-icons'
import { createFileRoute } from '@tanstack/react-router'
import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { absoluteUrl, createPageHead } from '@/lib/seo'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/debt-dashboard')({
  component: DebtDashboardPage,
  head: () =>
    createPageHead({
      path: '/debt-dashboard',
      extraLinks: markdownAlternateLinks('/debt-dashboard'),
      title: 'Debt tracker and payoff planner',
      description:
        'Track loan balances and monthly payments. Compare estimated payoff dates and see how extra payments may affect the time to repay.',
    }),
})

const APP_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'CediWise Debt Dashboard',
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Android, iOS',
  url: absoluteUrl('/debt-dashboard'),
  areaServed: {
    '@type': 'Country',
    name: 'Ghana',
  },
} as const

const highlights = [
  {
    title: 'Track different debts',
    description:
      'Record a bank loan, salary advance, susu contribution, or personal debt in the same list.',
  },
  {
    title: 'Monthly repayments',
    description:
      'See how much of your salary goes to debt repayments each month.',
  },
  {
    title: 'Payoff dates',
    description:
      'Know when each loan ends if you keep paying as planned.',
  },
  {
    title: 'Estimated interest',
    description:
      'Review the estimated interest over the loan term alongside each monthly payment.',
  },
  {
    title: 'Compare extra payments',
    description:
      'Compare payoff estimates with an extra amount added to a payment.',
  },
  {
    title: 'Include payments in your budget',
    description:
      'Debt payments count as spending in your monthly plan.',
  },
]

function DebtDashboardPage() {
  return (
    <>
      <FeatureInsightLayout
        title="Plan your debt payments."
        tagline="Debt"
        description="Track loan balances and repayments. Compare estimated payoff dates and see how extra payments may affect the schedule."
        icon={TrendingDown}
        iconBgColor="bg-rose-500/20"
        image="/assets/ios/img-12.webp"
        highlights={highlights}
      >
        <h2>What the debt dashboard tracks</h2>
        <p>
          Add each loan or balance, along with its repayment amount and interest rate when you know
          it. The dashboard totals what you owe and what you pay each month.
        </p>

        <h2>Review your payoff plan</h2>
        <p>
          <strong>Add each debt.</strong> Enter its name, remaining balance, interest rate if known,
          and monthly payment.
        </p>
        <p>
          <strong>Check the totals.</strong> Review your combined balance and monthly repayments.
        </p>
        <p>
          <strong>Record payments.</strong> Update each balance after you pay to see your progress.
        </p>
        <p>
          <strong>Compare an extra payment.</strong> Enter an additional amount to see how it may
          change the estimated payoff date and interest.
        </p>

        <h2>Debt-to-income (in plain language)</h2>
        <p>
          Debt-to-income compares your monthly debt payments with your income. Use the ratio as one
          part of your budget review. It does not determine whether a loan is affordable on its own.
        </p>

        <h2>Common in Ghana</h2>
        <p>
          Record salary advances, MoMo loans, susu obligations, and shop credit alongside bank loans.
          Seeing the balances together can help you compare repayment priorities.
        </p>

        <h2>Works well with</h2>
        <ul>
          <li>
            <a href="/budgeting-tool">Budgeting tool</a> so repayments are part of your monthly plan.
          </li>
          <li>
            <a href="/salary-calculator">Salary calculator</a> to know your real take-home first.
          </li>
        </ul>
      </FeatureInsightLayout>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(APP_JSON_LD) }}
      />
    </>
  )
}
