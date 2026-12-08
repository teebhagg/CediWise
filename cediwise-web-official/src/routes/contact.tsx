'use client'

import { Footer } from '@/components/layout/Footer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { createPageHead } from '@/lib/seo'
import { markdownAlternateLinks } from '@/lib/agent/twins'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft01Icon, ArrowRight01Icon, CheckmarkCircle01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export const Route = createFileRoute('/contact')({
  component: ContactPage,
  head: () =>
    createPageHead({
      path: '/contact',
      extraLinks: markdownAlternateLinks('/contact'),
      title: 'Contact and support',
      description: 'Get help with CediWise salary estimates, budgeting, SME Ledger, account billing, or a technical issue.',
    }),
})

const topics = [
  'Salary and PAYE',
  'Budgeting or debt',
  'SME Ledger',
  'Account or billing',
  'Bug or technical issue',
  'Something else',
]

const sampleQuestions = [
  'Can you explain a PAYE or SSNIT estimate?',
  'I found a problem in the app. Here is what happened.',
  'I have a feature suggestion for CediWise.',
]

const providers = ['gmail.com', 'yahoo.com', 'outlook.com', 'icloud.com', 'custom'] as const

function ContactPage() {
  const [step, setStep] = useState(0)
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [provider, setProvider] = useState<(typeof providers)[number]>('gmail.com')
  const [direction, setDirection] = useState(1)
  const reduceMotion = useReducedMotion()

  const email = useMemo(() => {
    const value = emailInput.trim()
    if (provider === 'custom' || !value) return value
    return `${value.split('@')[0] ?? ''}@${provider}`
  }, [emailInput, provider])

  const canContinue = step === 0 ? selectedTopics.length > 0 : step === 1 ? message.trim().length >= 10 : name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

  const moveToStep = (nextStep: number) => {
    setDirection(nextStep > step ? 1 : -1)
    setStep(nextStep)
  }

  const toggleTopic = (topic: string) => {
    setSelectedTopics((current) => current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic])
  }

  const sendMessage = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canContinue) return
    const subject = encodeURIComponent(`CediWise enquiry: ${selectedTopics.join(', ')}`)
    const body = encodeURIComponent(`From: ${name.trim()}\nEmail: ${email}\nTopics: ${selectedTopics.join(', ')}\n\n${message.trim()}`)
    window.location.href = `mailto:joshua.ansah@cediwise.app?subject=${subject}&body=${body}`
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-zinc-50">
      <div className="fixed inset-0 -z-10 pointer-events-none" aria-hidden="true">
        <div className="absolute top-0 right-0 h-[400px] w-[50dvw] rounded-full bg-primary/10 blur-[120px]" />
        <div className="absolute bottom-1/3 left-0 h-[300px] w-[40dvw] rounded-full bg-primary/5 blur-[100px]" />
      </div>
      <main className="relative pb-24 pt-32">
        <div className="mx-auto max-w-3xl px-6 sm:px-12">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-zinc-400 transition-colors hover:text-primary">
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />Back to home
          </Link>

          <header className="mb-10 mt-10">
            <p className="text-sm font-medium uppercase tracking-[0.16em] text-primary">Contact CediWise</p>
            <h1 className="mt-3 text-4xl font-medium tracking-tight text-white sm:text-5xl">How can we help?</h1>
            <p className="mt-4 max-w-2xl text-zinc-400">Choose a topic, write a message, and add your name and email. You can edit a suggested message before opening your email app.</p>
          </header>

          <section aria-label={`Contact form, step ${step + 1} of 3`}>
            <div className="mb-8 flex items-center gap-3" aria-label={`Step ${step + 1} of 3`}>
              {[0, 1, 2].map((item) => <span key={item} className={`h-1.5 flex-1 rounded-full ${item <= step ? 'bg-primary' : 'bg-white/10'}`} />)}
              <span className="shrink-0 text-xs text-zinc-500">{step + 1} of 3</span>
            </div>

            <form onSubmit={sendMessage}>
              <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={step}
                custom={direction}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * -24 }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              >
              {step === 0 && <fieldset>
                <legend className="text-xl font-medium">What would you like to talk about?</legend>
                <p className="mt-2 text-sm text-zinc-400">Choose all that apply.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {topics.map((topic) => {
                    const active = selectedTopics.includes(topic)
                    return <button key={topic} type="button" aria-pressed={active} onClick={() => toggleTopic(topic)} className={`flex min-h-14 items-center justify-between rounded-full border px-5 text-left text-sm transition-colors active:scale-[0.98] ${active ? 'border-primary/60 bg-primary/10 text-white' : 'border-white/10 bg-black/10 text-zinc-300 hover:border-white/20 hover:bg-white/[0.04]'}`}>
                      {topic}{active && <HugeiconsIcon icon={CheckmarkCircle01Icon} className="size-5 text-primary" />}
                    </button>
                  })}
                </div>
              </fieldset>}

              {step === 1 && <div>
                <h2 className="text-xl font-medium">What’s on your mind?</h2>
                <p className="mt-2 text-sm text-zinc-400">Choose a suggested question or write your own message.</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {sampleQuestions.map((question) => <button key={question} type="button" onClick={() => setMessage(question)} className="rounded-full border border-white/10 px-3 py-2 text-left text-xs text-zinc-300 transition-colors hover:border-primary/40 hover:text-white">{question}</button>)}
                </div>
                <Textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={7} maxLength={2000} placeholder="Add a few details so we can help…" className="mt-5 min-h-40 border-white/10 bg-black/20 text-white placeholder:text-zinc-600" aria-label="Your message" />
                <p className="mt-2 text-right text-xs text-zinc-500">{message.length}/2000 · at least 10 characters</p>
              </div>}

              {step === 2 && <div>
                <h2 className="text-xl font-medium">Where can we reply?</h2>
                <p className="mt-2 text-sm text-zinc-400">We’ll open your email app with your message ready to send.</p>
                <label className="mt-6 block text-sm font-medium text-zinc-200" htmlFor="contact-name">Name</label>
                <Input id="contact-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" className="mt-2 h-12 border-white/10 bg-black/20 text-white placeholder:text-zinc-600" required />
                <label className="mt-5 block text-sm font-medium text-zinc-200" htmlFor="contact-email-name">Email</label>
                <div className="mt-2 flex min-w-0 items-center rounded-full border border-white/10 bg-black/20 px-2 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20">
                  <Input id="contact-email-name" type="text" inputMode="email" autoComplete="email" value={emailInput} onChange={(event) => setEmailInput(provider === 'custom' ? event.target.value : event.target.value.split('@')[0] ?? '')} placeholder={provider === 'custom' ? 'you@yourdomain.com' : 'you'} aria-label={provider === 'custom' ? 'Email address' : 'Email username'} className="h-12 min-w-0 flex-1 border-0 bg-transparent text-white shadow-none focus-visible:ring-0" required />
                  {provider !== 'custom' && <span className="shrink-0 pr-1 text-sm text-zinc-400">@{provider}</span>}
                  <Select value={provider} onValueChange={(value) => {
                    const nextProvider = value as (typeof providers)[number]
                    if (nextProvider === 'custom' && provider !== 'custom' && emailInput.trim()) {
                      setEmailInput(`${emailInput.trim()}@${provider}`)
                    } else if (provider === 'custom' && nextProvider !== 'custom') {
                      setEmailInput(emailInput.split('@')[0] ?? '')
                    }
                    setProvider(nextProvider)
                  }}>
                    <SelectTrigger aria-label="Email provider" className="h-9 w-auto shrink-0 rounded-full border-0 bg-white/[0.06] px-3 text-xs text-zinc-200 shadow-none hover:bg-white/10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {providers.map((item) => <SelectItem key={item} value={item}>{item === 'custom' ? 'Custom' : `@${item}`}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && <p className="mt-2 text-sm text-rose-300">Enter a valid email address.</p>}
              </div>}
              </motion.div>
              </AnimatePresence>

              <div className="mt-8 flex items-center justify-between border-t border-white/10 pt-6">
                <Button type="button" variant="ghost" onClick={() => moveToStep(Math.max(0, step - 1))} disabled={step === 0} className="text-zinc-300 hover:text-white">Back</Button>
                {step < 2 ? <Button type="button" onClick={() => moveToStep(Math.min(2, step + 1))} disabled={!canContinue} className="gap-2 bg-primary px-5 text-primary-foreground hover:bg-primary/90">Continue<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" /></Button> : <Button type="submit" disabled={!canContinue} className="gap-2 bg-primary px-5 text-primary-foreground hover:bg-primary/90">Open email to send<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" /></Button>}
              </div>
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  )
}
