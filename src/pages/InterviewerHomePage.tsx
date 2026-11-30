import { Link } from 'react-router-dom'
import {
  Briefcase,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Shield,
  UserRound,
} from 'lucide-react'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { Card } from '../components/ui/primitives.tsx'
import { useSession } from '../state/session.tsx'

const shortcuts = [
  {
    to: '/interviewer/dashboard',
    title: 'Dashboard',
    body: 'Metrics, setup status, and what needs attention today.',
    icon: LayoutDashboard,
  },
  {
    to: '/interviewer/bookings',
    title: 'Bookings',
    body: 'Accept requests, join interviews, and manage session history.',
    icon: ClipboardList,
  },
  {
    to: '/interviewer/calendar',
    title: 'Calendar',
    body: 'Set the hours candidates can book.',
    icon: CalendarDays,
  },
  {
    to: '/interviewer/services',
    title: 'Services',
    body: 'Interview types, duration, and pricing.',
    icon: Briefcase,
  },
  {
    to: '/interviewer/profile',
    title: 'Profile',
    body: 'How candidates see your experience and skills.',
    icon: UserRound,
  },
  {
    to: '/interviewer/verification',
    title: 'Verification',
    body: 'Trust signals for your expert account.',
    icon: Shield,
  },
] as const

export function InterviewerHomePage() {
  const { account } = useSession()
  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'

  return (
    <div className="space-y-8">
      <ExpertsPageHero
        title={`Welcome, ${firstName}`}
        subtitle={
          account?.email
            ? `${account.email} — jump into the part of your workspace you need.`
            : 'Jump into the part of your workspace you need.'
        }
      />

      <section>
        <h2 className="text-lg font-semibold text-navy-950">Workspace</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Shortcuts to your tools. Pending requests and session lists stay on Bookings; metrics and setup checks stay on
          Dashboard.
        </p>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shortcuts.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="block h-full">
                <Card className="group h-full p-5 transition hover:border-coral-600/30 hover:shadow-md">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-coral-50 text-coral-700 ring-1 ring-coral-600/10 transition group-hover:bg-coral-600 group-hover:text-white">
                    <item.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 font-semibold text-navy-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
                  <p className="mt-3 text-sm font-medium text-coral-700 group-hover:underline">Open {item.title}</p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}