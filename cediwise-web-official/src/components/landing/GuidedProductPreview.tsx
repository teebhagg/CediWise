'use client'

import { Link } from '@tanstack/react-router'
import { useState } from 'react'

const previews = [
  {
    id: 'budget',
    label: 'Monthly budget',
    title: 'See where a sample budget stands',
    rows: [
      ['Monthly plan', 'GH₵3,000'],
      ['Recorded spending', 'GH₵1,950'],
      ['Remaining in plan', 'GH₵1,050'],
    ],
    description: 'Illustrative figures only. Your own budget stays in the app.',
    href: '/budgeting-tool',
    cta: 'Explore budgeting',
  },
  {
    id: 'salary',
    label: 'Salary estimate',
    title: 'Review the parts of a salary estimate',
    rows: [
      ['Monthly gross pay', 'Your amount'],
      ['SSNIT and PAYE', 'Estimated'],
      ['Take-home pay', 'Estimated'],
    ],
    description: 'Use the calculator for an estimate based on its displayed tax rule and assumptions.',
    href: '/try-salary-calculator',
    cta: 'Try the salary calculator',
  },
  {
    id: 'business',
    label: 'Business records',
    title: 'Review a sample month of business activity',
    rows: [
      ['Sales recorded', 'Sample only'],
      ['Expenses recorded', 'Sample only'],
      ['Monthly summary', 'In the ledger'],
    ],
    description: 'The preview contains no customer or business records.',
    href: '/sme-ledger',
    cta: 'Explore the SME ledger',
  },
] as const

export function GuidedProductPreview() {
  const [selectedId, setSelectedId] = useState<(typeof previews)[number]['id']>('budget')
  const selected = previews.find((preview) => preview.id === selectedId) ?? previews[0]

  return (
    <section aria-labelledby="guided-preview-heading" className="mx-auto max-w-7xl px-6 py-20 lg:py-28">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-semibold uppercase tracking-wider text-primary">Try a sample</p>
        <h2 id="guided-preview-heading" className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          See how CediWise helps you plan
        </h2>
        <p className="mt-4 text-base leading-7 text-zinc-400">
          These examples are illustrative. They do not use, save, or represent your personal data.
        </p>
      </div>

      <div className="mx-auto mt-8 flex max-w-3xl flex-wrap justify-center gap-2" role="group" aria-label="Choose a product sample">
        {previews.map((preview) => {
          const isSelected = preview.id === selectedId
          return (
            <button
              key={preview.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(preview.id)}
              className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${isSelected ? 'border-primary bg-primary/15 text-white' : 'border-white/15 text-zinc-300 hover:border-white/30'}`}
            >
              {preview.label}
            </button>
          )
        })}
      </div>

      <div
        id="guided-preview-panel"
        role="region"
        aria-label={`${selected.label} sample`}
        className="mx-auto mt-6 max-w-3xl rounded-2xl border border-white/10 bg-zinc-900/70 p-5 sm:p-8"
        aria-live="polite"
      >
        <h3 className="text-xl font-semibold text-white">{selected.title}</h3>
        <dl className="mt-5 divide-y divide-white/10">
          {selected.rows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt className="text-sm text-zinc-400">{label}</dt>
              <dd className="text-sm font-semibold text-zinc-100">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 pr-32 text-sm leading-6 text-zinc-400 sm:pr-0">{selected.description}</p>
        <Link
          to={selected.href}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {selected.cta}
        </Link>
      </div>
    </section>
  )
}
