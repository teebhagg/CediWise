import { FeatureInsightLayout } from '@/components/features/FeatureInsightLayout'
import { GRA_PAYE_REFERENCE_URL } from '@/lib/ghanaTax'
import { createPageHead, getAppSchema, getFAQSchema } from '@/lib/seo'
import { CreditCardIcon } from '@hugeicons/core-free-icons'
import { createFileRoute, Link } from '@tanstack/react-router'
import { markdownAlternateLinks } from '@/lib/agent/twins'

export const Route = createFileRoute('/salary-calculator/')({
  component: SalaryCalculatorPage,
  head: () =>
    createPageHead({
      path: '/salary-calculator',
      extraLinks: markdownAlternateLinks('/salary-calculator'),
      title: 'Ghana salary calculator for PAYE and SSNIT',
      description:
        'Estimate your take-home pay with the 2026 GRA PAYE bands and SSNIT deductions. Compare the free calculator result with your payslip.',
      schemas: [
        getAppSchema(),
        getFAQSchema([
          {
            question: 'How does CediWise calculate PAYE in Ghana?',
            answer:
              'We apply the official GRA monthly tax bands for 2026 to your gross salary, step by step through each bracket, then subtract SSNIT to show net pay.',
          },
          {
            question: 'Does the calculator include SSNIT?',
            answer:
              'Yes. Employee SSNIT (5.5%) is deducted along with PAYE, so net pay reflects both.',
          },
          {
            question: 'Can I check my salary for free on the web?',
            answer:
              'Yes. Use the try salary calculator for three free checks per day. The app offers unlimited checks and saved breakdowns.',
          },
        ]),
      ],
    }),
})

const highlights = [
  {
    title: 'PAYE explained',
    description:
      'Pay As You Earn is income tax taken from your salary before you receive it. Bands depend on how much you earn.',
  },
  {
    title: 'SSNIT explained',
    description:
      'Social Security deduction (5.5% from you). Goes to your retirement account.',
  },
  {
    title: 'Net take-home',
    description:
      'What actually hits your bank or MoMo after deductions. The number that matters for budgeting.',
  },
  {
    title: '2026 GRA tables',
    description:
      'Built on current Ghana Revenue Authority rates. Updated when GRA publishes changes.',
  },
  {
    title: 'Compare salaries',
    description:
      'See how deductions change when gross pay goes up. Useful for job offers and negotiations.',
  },
  {
    title: 'Free web check',
    description:
      'Three calculations per day on the website. Unlimited in the app.',
  },
]

function SalaryCalculatorPage() {
  return (
    <>
      <FeatureInsightLayout
      title="Check your take-home pay."
        tagline="Salary & tax"
      description="Estimate PAYE, SSNIT, and take-home pay from your gross salary. Compare the breakdown with your payslip."
        icon={CreditCardIcon}
        iconBgColor="bg-emerald-500/20"
        image="/assets/ios/img-5.webp"
        highlights={highlights}
      >
        <div className="mb-10 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5 max-w-2xl">
          <p className="text-sm font-medium text-emerald-300 mb-2">
            Free salary calculator
          </p>
          <p className="text-sm text-zinc-300 leading-relaxed mb-4">
            Enter your gross monthly salary to see estimated SSNIT, PAYE, and take-home pay using
            2026 GRA tables. The web calculator allows three checks per day.
          </p>
          <Link
            to="/try-salary-calculator"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
          >
            Check my pay
          </Link>
        </div>

        <h2>What PAYE and SSNIT mean</h2>
        <p>
          <strong>Gross salary</strong> is your pay before deductions. <strong>SSNIT</strong> is your
          employee pension contribution. <strong>PAYE</strong> is income tax calculated using
          progressive bands on chargeable income.
        </p>
        <p>
          <strong>Net pay</strong> is what remains after deductions. Compare the calculator&apos;s
          estimate with your payslip and ask payroll about any differences.
        </p>

        <h2>How the calculator works</h2>
        <p>
          Enter gross monthly pay in cedis. CediWise estimates employee SSNIT (5.5%), PAYE
          on chargeable income, and net pay. The result shows each amount separately.
        </p>

        <h2>When to double-check your payslip</h2>
        <p>
          Check your figures after starting a job, receiving a raise, or seeing a change in your
          deductions. The calculator is an estimate. Ask payroll or a tax professional about your
          specific allowances and tax treatment.
        </p>

        <h2>Official reference</h2>
        <p>
          For the published PAYE bands, see the{' '}
          <a
            href={GRA_PAYE_REFERENCE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            GRA PAYE reference page
          </a>
          . CediWise is not affiliated with GRA. Use the calculator as a guide and confirm questions
          about your payslip with HR or a tax professional.
        </p>

        <h2>Next steps</h2>
        <ul>
          <li>
            <Link to="/try-salary-calculator">Run the free calculator</Link>
          </li>
          <li>
            <a href="/budgeting-tool">Plan spending</a> from your real net pay
          </li>
          <li>
            <a href="/financial-literacy">Read lessons</a> on PAYE and saving
          </li>
        </ul>
      </FeatureInsightLayout>
    </>
  )
}
