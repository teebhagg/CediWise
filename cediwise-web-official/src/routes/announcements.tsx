import { createFileRoute, redirect } from '@tanstack/react-router'

// Retired page; keeps old links and search results working.
export const Route = createFileRoute('/announcements')({
  beforeLoad: () => {
    throw redirect({ to: '/pricing', statusCode: 301 })
  },
})
