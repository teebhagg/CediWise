import { Invoice02Icon, Target02Icon, PercentIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon as HugeIcon } from '@hugeicons/react'
import { createFileRoute } from '@tanstack/react-router'
import { GlassCard } from '@/components/ui/glass-card'
import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { createPageHead, getAppSchema, getFAQSchema } from '@/lib/seo'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/sme-ledger')({
  component: SMELedgerPage,
  head: () =>
    createPageHead({
      path: '/sme-ledger',
      extraLinks: markdownAlternateLinks('/sme-ledger'),
      title: 'Small business ledger and VAT tracker for Ghana',
      description:
        'Record business sales and expenses, review VAT estimates, track turnover against the GHS 750,000 goods threshold, and export entries as CSV.',
      schemas: [
        getAppSchema({ freeOffer: false }),
        getFAQSchema([
          {
            question: 'What is the VAT threshold for small businesses in Ghana?',
            answer:
              'Under Act 1151, many goods businesses must register for VAT when annual turnover reaches GHS 750,000. Service businesses often register regardless of turnover. CediWise tracks your running total and warns you as you approach the limit.',
          },
          {
            question: 'How does CediWise calculate VAT?',
            answer:
              'You log sales and expenses. For entries you mark as taxable, the app estimates VAT at 20%, which is VAT 15% plus NHIL 2.5% and GETFund 2.5%, so you do not have to work it out on a calculator each time.',
          },
        ]),
      ],
    }),
})

const highlights = [
  {
    title: 'Record sales and expenses',
    description:
      'Add income and costs, then group entries by category for your reports.',
  },
  {
    title: 'Review VAT estimates',
    description:
      'See VAT estimates for eligible amounts recorded in the ledger.',
  },
  {
    title: 'GHS 750K alert',
    description:
      'Track recorded turnover against the GHS 750,000 goods registration threshold.',
  },
  {
    title: 'Monthly profit snapshot',
    description:
      'Revenue minus expenses for the month.',
  },
  {
    title: 'CSV for your accountant',
    description:
      'Export a CSV file to share your records with an accountant.',
  },
  {
    title: 'For small businesses',
    description:
      'Record sales and expenses for a shop, freelance business, or side business.',
  },
]

function SMELedgerPage() {
  return (
    <FeatureInsightLayout
      title="Keep business records in one ledger."
      tagline="SME Ledger"
      description="Record sales and expenses, review cash flow and VAT estimates, and export your ledger."
      icon={Invoice02Icon}
      iconBgColor="bg-blue-500/30"
      image="/assets/ios/img-4.webp"
      highlights={highlights}
    >
      <div className="grid gap-6 md:grid-cols-2 mt-8">
        <GlassCard
          label="VAT + NHIL + GETFund (Act 1151)"
          value="20% combined"
          icon={<HugeIcon icon={PercentIcon} size={20} />}
          iconBgColor="bg-blue-500/20"
          iconColor="text-blue-400"
        />
        <GlassCard
          label="Turnover watch"
          value="GHS 750K alert"
          icon={<HugeIcon icon={Target02Icon} size={20} />}
          iconBgColor="bg-orange-500/20"
          iconColor="text-orange-400"
        />
      </div>

      <div className="mt-12 space-y-6">
        <h2>What the ledger records</h2>
        <p>
          Record sales and expenses, then review totals and estimated profit for the month. The
          ledger is designed for shops, online sellers, freelancers, and other small businesses.
        </p>

        <h2>Use the ledger</h2>
        <p>
          <strong>Record a sale.</strong> Enter the amount, date, and item. Mark whether VAT applies.
        </p>
        <p>
          <strong>Record an expense.</strong> Add costs such as stock, delivery, airtime, packaging,
          or transport.
        </p>
        <p>
          <strong>Review monthly totals.</strong> Check sales, expenses, estimated profit, and VAT
          totals where they apply.
        </p>
        <p>
          <strong>Track turnover.</strong> For goods businesses, compare recorded turnover with the
          GHS 750,000 annual registration threshold. Registration rules can differ for service
          businesses, so check current GRA guidance for your business.
        </p>

        <h2>VAT in plain language</h2>
        <p>
          VAT is a tax on taxable sales. Registered businesses charge it and file returns with GRA.
          The ledger estimates VAT for entries marked as taxable. Confirm your filing and
          registration obligations with GRA or a tax professional.
        </p>

        <h2>Why records matter</h2>
        <p>
          Keeping dated sales and expense records makes it easier to review business performance and
          prepare information for an accountant or lender.
        </p>

        <h2>Works well with</h2>
        <ul>
          <li>
            <a href="/salary-calculator">Salary calculator</a> if you also earn a wage.
          </li>
          <li>
            <a href="/budgeting-tool">Budgeting tool</a> to separate personal spending from business
            cash.
          </li>
          <li>
            <a href="/financial-literacy">Financial literacy</a> for VAT and MoMo basics.
          </li>
        </ul>
      </div>
    </FeatureInsightLayout>
  )
}
