import { ChartLineDataIcon } from '@hugeicons/core-free-icons'
import { createFileRoute } from '@tanstack/react-router'
import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { absoluteUrl, createPageHead } from '@/lib/seo'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/budgeting-tool')({
  component: BudgetingToolPage,
  head: () =>
    createPageHead({
      path: '/budgeting-tool',
      extraLinks: markdownAlternateLinks('/budgeting-tool'),
      title: 'Ghana budgeting app for monthly expenses',
      description:
        'Plan a monthly budget in cedis. Set category limits, record MoMo or cash expenses, and check how much remains for the month.',
    }),
})

const APP_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'CediWise Budgeting Tool',
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Android, iOS',
  url: absoluteUrl('/budgeting-tool'),
  areaServed: {
    '@type': 'Country',
    name: 'Ghana',
  },
} as const

const highlights = [
  {
    title: 'Set category limits',
    description:
      'Set limits for food, transport, rent, MoMo, and savings.',
  },
  {
    title: 'See what remains',
    description:
      'Check how much of each category you have spent and how much is left this month.',
  },
  {
    title: 'Safe to spend today',
    description:
      'Check the daily amount available based on your budget for the month.',
  },
  {
    title: 'Spending estimate',
    description:
      'See an estimate of when your available money may run out if spending continues at the same pace.',
  },
  {
    title: 'Spending charts',
    description:
      'Use bar, line, and donut charts to review spending by category and period.',
  },
  {
    title: 'Works offline',
    description:
      'Record expenses offline and sync them when you reconnect.',
  },
]

function BudgetingToolPage() {
  return (
    <>
      <FeatureInsightLayout
        title="Plan your monthly budget."
        tagline="Budgeting"
        description="Set spending limits in cedis, track MoMo and cash expenses, and see what remains for the month."
        icon={ChartLineDataIcon}
        iconBgColor="bg-primary/30"
        image="/assets/ios/img-2.webp"
        highlights={highlights}
      >
        <h2>What the budget tracks</h2>
        <p>
          Add your income, choose spending categories, and set a limit for each one. As you log
          expenses, CediWise shows how your spending compares with the plan.
        </p>

        <h2>Set up a budget</h2>
        <p>
          <strong>Start with your take-home pay.</strong> Use the salary calculator or enter your net
          income for the month.
        </p>
        <p>
          <strong>Set category limits.</strong> Add rent, utilities, food, data, savings, and other
          expenses. Use the 50/30/20 rule as a guide or choose your own amounts.
        </p>
        <p>
          <strong>Record expenses.</strong> Add cash and MoMo spending as it happens. Each entry
          updates the amounts left in your categories.
        </p>
        <p>
          <strong>Review what remains.</strong> Check your daily spending estimate and how much is
          left for the rest of the month.
        </p>

        <h2>Review spending</h2>
        <p>
          Charts group your logged expenses by category and time period. Review food, transport,
          subscriptions, and MoMo entries from the same budget screen.
        </p>

        <h2>Works well with</h2>
        <ul>
          <li>
            <a href="/salary-calculator">Salary calculator</a> to start from the right net pay.
          </li>
          <li>
            <a href="/debt-dashboard">Debt dashboard</a> so loan repayments sit inside your budget.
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
