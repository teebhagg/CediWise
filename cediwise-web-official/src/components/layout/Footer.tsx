'use client'

import {
  InstagramIcon,
  NewTwitterIcon,
  TiktokIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link } from '@tanstack/react-router'
import { motion } from 'framer-motion'
import { NewsletterSignupForm } from '@/components/newsletter/NewsletterSignupForm'

const footerLinks = [
  {
    title: 'Product',
    links: [
      { name: 'Pricing', href: '/pricing' },
      { name: 'Salary Calculator', href: '/salary-calculator' },
      { name: 'Try Salary Calculator', href: '/try-salary-calculator' },
      { name: 'Budgeting Tool', href: '/budgeting-tool' },
      { name: 'SME Ledger', href: '/sme-ledger' },
      { name: 'Financial Literacy', href: '/financial-literacy' },
      { name: 'Feedback', href: '/feedback' },
      { name: 'Changelog', href: '/changelog' },
    ],
  },
  {
    title: 'Company',
    links: [
      { name: 'About', href: '/about' },
      { name: 'Contact', href: '/contact' },
      { name: 'Privacy Policy', href: '/privacy' },
      { name: 'Terms of Service', href: '/terms' },
    ],
  },
]

const socialLinks = [
  { icon: NewTwitterIcon, href: 'https://x.com/cediwiseapp', label: 'X' },
  { icon: InstagramIcon, href: 'https://www.instagram.com/cediwiseapp/', label: 'Instagram' },
  { icon: TiktokIcon, href: 'https://www.tiktok.com/@cediwiseapp', label: 'TikTok' },
]

export function Footer() {
  return (
    <footer className="relative border-t border-white/5 bg-[#0A0A0A] pt-24 pb-12">
      <div className="container mx-auto px-6">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-4 lg:gap-8">
          {/* Brand Section */}
          <div className="lg:col-span-1">
            <div className="flex items-center gap-3 mb-6">
              <img
                src="/cediwise-smooth-light-logo.png"
                alt="CediWise"
                className="h-10 w-auto"
                loading="lazy"
              />
              <span className="text-2xl font-bold text-white tracking-tighter">
                CediWise
              </span>
            </div>
            <p className="text-zinc-400 text-sm leading-relaxed max-w-xs mb-8">
              Salary estimates, budgeting, and small-business records for Ghana.
            </p>
            <div className="flex gap-4">
              {socialLinks.map((social) => (
                <motion.a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  whileHover={{ y: -3, color: 'var(--primary)' }}
                  className="size-10 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 transition-colors hover:bg-white/10"
                >
                  <HugeiconsIcon icon={social.icon} className="size-5" />
                </motion.a>
              ))}
            </div>
          </div>

          {/* Links Sections */}
          {footerLinks.map((section) => (
            <div key={section.title} className="lg:col-span-1">
              <h2 className="text-white font-bold mb-6">{section.title}</h2>
              <ul className="space-y-4">
                {section.links.map((link) => (
                  <li key={link.name}>
                    <Link
                      to={link.href}
                      className="text-zinc-400 text-sm hover:text-primary transition-colors duration-300"
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Newsletter Section */}
          <div className="lg:col-span-1">
            <h2 className="text-white font-bold mb-6">Newsletter</h2>
            <p className="text-zinc-400 text-sm mb-6">
              CediWise updates and practical notes on PAYE, budgeting, debt, and business money in Ghana.
            </p>
            <NewsletterSignupForm source="footer" compact />
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-24 pt-8 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-6">
          <p className="text-zinc-500 text-xs">
            © {new Date().getFullYear()} CediWise. All rights reserved.
            <span className="ml-2 italic text-zinc-600">
              Built for Ghanaians.
            </span>
          </p>
          <div className="flex items-center gap-8">
            <Link
              to="/changelog"
              className="text-zinc-500 text-xs font-medium transition-colors hover:text-white"
            >
              Product updates
            </Link>
            <a
              href="/privacy"
              className="text-zinc-500 text-xs hover:text-white transition-colors"
            >
              Privacy
            </a>
            <a
              href="/terms"
              className="text-zinc-500 text-xs hover:text-white transition-colors"
            >
              Terms
            </a>
          </div>
        </div>
      </div>

      {/* Background Decorative Gradient */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 -z-10 h-[300px] w-full max-w-4xl bg-primary/5 blur-[120px] rounded-full pointer-events-none" />
    </footer>
  )
}
