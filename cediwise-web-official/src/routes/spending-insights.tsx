import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { absoluteUrl, createPageHead } from '@/lib/seo'
import { ChartLineDataIcon } from '@hugeicons/core-free-icons'
import { createFileRoute } from '@tanstack/react-router'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/spending-insights')({
  component: SpendingInsightsPage,
  head: () =>
    createPageHead({
      path: '/spending-insights',
      extraLinks: markdownAlternateLinks('/spending-insights'),
      title: 'Spending tracker and charts',
      description:
        'Review expenses recorded in CediWise by category and time period. Charts use your entries, so you can start without connecting a bank account.',
    }),
})

const APP_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'CediWise Spending Insights',
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Android, iOS',
  url: absoluteUrl('/spending-insights'),
  areaServed: {
    '@type': 'Country',
    name: 'Ghana',
  },
} as const

const highlights = [
  {
    title: 'Choose a chart',
    description:
      'Use bar, line, or donut charts to view your logged expenses.',
  },
  {
    title: 'Pick your time range',
    description:
      'Choose a week, month, six months, or year to compare spending over time.',
  },
  {
    title: 'By category',
    description:
      'Compare spending on food, transport, bills, and subscriptions.',
  },
  {
    title: 'Average spend',
    description:
      'Review average spending by week or month against your usual amount.',
  },
  {
    title: 'From real entries',
    description:
      'Charts use expenses you enter in CediWise. You can start without connecting a bank account.',
  },
  {
    title: 'Ghana categories',
    description:
      'Use categories such as food, trotro, MoMo, church, and family support.',
  },
]

function SpendingInsightsPage() {
  return (
    <>
      <FeatureInsightLayout
        title="Review your spending by category."
        tagline="Spending insights"
        description="Use charts to review expenses you have logged, by category and time period."
        icon={ChartLineDataIcon}
        iconBgColor="bg-primary/30"
        image="/assets/ios/img-9.webp"
        highlights={highlights}
      >
        <h2>What the charts show</h2>
        <p>
          The charts group your logged MoMo and cash expenses by category, such as food, transport,
          data, and rent. Spending insights are part of the{' '}
          <a href="/budgeting-tool">budgeting tool</a>, not a separate product.
        </p>

        <h2>Choose a period and chart</h2>
        <p>
          Log expenses in CediWise, open Spending Insights, and choose a time range. Bar charts help
          compare periods, line charts show changes over time, and donut charts show each category&apos;s
          share of the total.
        </p>

        <h2>Example</h2>
        <p>
          For example, a monthly chart might show food at 35% and transport at 28% of logged spending.
          Use the breakdown to decide whether to change a category limit next month.
        </p>

        <h2>Works well with</h2>
        <ul>
          <li>
            <a href="/budgeting-tool">Budgeting tool</a> to set limits after you see the pattern.
          </li>
          <li>
            <a href="/debt-dashboard">Debt dashboard</a> to compare loan payments with daily spending.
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
