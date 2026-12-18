// @vitest-environment jsdom

import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GuidedProductPreview } from './GuidedProductPreview'
import type { ReactNode } from 'react'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to, ...props }, children),
}))

describe('GuidedProductPreview', () => {
  it('labels the examples as illustrative and non-persistent', () => {
    render(createElement(GuidedProductPreview))
    expect(screen.getAllByText(/illustrative/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/do not use, save, or represent your personal data/i)).toBeTruthy()
  })

  it('offers clear routes to the three related product journeys', () => {
    render(createElement(GuidedProductPreview))
    expect(screen.getByRole('link', { name: 'Explore budgeting' }).getAttribute('href')).toBe('/budgeting-tool')

    fireEvent.click(screen.getByRole('button', { name: 'Salary estimate' }))
    expect(screen.getByRole('link', { name: 'Try the salary calculator' }).getAttribute('href')).toBe('/try-salary-calculator')

    fireEvent.click(screen.getByRole('button', { name: 'Business records' }))
    expect(screen.getByRole('link', { name: 'Explore the SME ledger' }).getAttribute('href')).toBe('/sme-ledger')
  })

  it('renders an accessible sample selector and heading hierarchy', () => {
    render(createElement(GuidedProductPreview))
    expect(screen.getByRole('group', { name: 'Choose a product sample' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Monthly budget' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('region', { name: 'Monthly budget sample' }).getAttribute('aria-live')).toBe('polite')
    expect(screen.getByRole('heading', { level: 2, name: 'See how CediWise helps you plan' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: 'See where a sample budget stands' })).toBeTruthy()
  })
})
