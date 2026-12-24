import { Link } from '@tanstack/react-router'
import { DAILY_CALCULATOR_LIMIT } from '@/lib/salaryCalculatorUsage'

export const HOME_FAQ = [
  {
    question: 'Is the salary calculator free?',
    answer: `Yes. The web salary calculator is free, with ${DAILY_CALCULATOR_LIMIT} checks a day that reset at midnight Ghana time. Smart Budget and SME Ledger are paid app plans. Eligible new subscribers get a 15-day free trial. After it ends, you pay only if you want to keep the paid tools, and you can cancel anytime.`,
  },
  {
    question: 'Does CediWise use the 2026 GRA tax bands?',
    answer:
      'The calculator uses the 2026 GRA tax bands and SSNIT rules. It shows each deduction separately. Compare the estimate with your payslip and confirm questions with payroll or GRA.',
  },
  {
    question: 'How do I check my payslip with CediWise?',
    answer:
      'Enter your gross monthly pay, then compare the take-home pay, PAYE, and SSNIT figures with the amounts on your payslip. A difference is a prompt to ask HR or payroll for the breakdown. It does not prove an error on its own.',
  },
  {
    question: 'Can CediWise help me budget in cedis?',
    answer:
      'Smart Budget helps you set category limits, track recurring bills, and review spending charts. It also includes debt tracking and offline access to budget data.',
  },
  {
    question: 'Can CediWise track VAT for a small business?',
    answer:
      'The SME Ledger records sales and expenses, calculates VAT on eligible entries, and tracks turnover against the GHS 750,000 goods registration threshold. You can also review a monthly profit and loss summary and export a CSV for your accountant.',
  },
  {
    question: 'Which devices is the app on?',
    answer:
      'The CediWise app is available on Android through Google Play and on iOS through the App Store. The salary calculator also runs in any modern web browser.',
  },
  {
    question: 'Is CediWise built for Ghana only?',
    answer:
      'CediWise is designed for Ghanaian users. It includes GRA and SSNIT salary estimates, MoMo spending categories, and tools for small-business records. Tax rules can change, so confirm current requirements with the relevant authority.',
  },
]

export function HomeFaq() {
  return (
    <section
      aria-labelledby="home-faq-heading"
      className="relative py-24 lg:py-32"
    >
      <div className="container mx-auto max-w-3xl px-6">
        <p className="mb-3 text-sm font-medium uppercase tracking-widest text-primary">
          Help
        </p>
        <h2
          id="home-faq-heading"
          className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
        >
          Common questions
        </h2>

        <div className="mt-10 space-y-6">
          {HOME_FAQ.map((item) => (
            <div
              key={item.question}
              className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-md"
            >
              <h3 className="text-lg font-semibold text-white">
                {item.question}
              </h3>
              <p className="mt-3 leading-relaxed text-zinc-400">
                {item.answer}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-10 text-zinc-400">
          Compare plans on the{' '}
          <Link
            to="/pricing"
            className="text-primary underline underline-offset-4"
          >
            pricing page
          </Link>{' '}
          or run your figures in the{' '}
          <Link
            to="/salary-calculator"
            className="text-primary underline underline-offset-4"
          >
            salary calculator guide
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
