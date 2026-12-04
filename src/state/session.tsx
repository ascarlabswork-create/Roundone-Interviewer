import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { clearPasswordRecoveryPending, markPasswordRecoveryPending } from '../lib/authRecovery.ts'
import { supabase } from '../lib/supabase.ts'
import {
  claimInterviewerPersona,
  getCurrentUser,
  signOut as signOutRequest,
} from '../services/auth.ts'
import { getCurrentInterviewer, type InterviewerAccount } from '../services/interviewer.ts'
import { clearAvailabilityProfileIdCache } from '../services/interviewerAvailability.ts'
import {
  getMyProfile,
  hydrateInterviewerSignupFromMetadata,
  type ProfileRole,
} from '../services/interviewerProfile.ts'

type SessionStatus = 'loading' | 'anonymous' | 'authenticated'

export type SessionProfile = {
  id: string
  role: ProfileRole
  full_name: string
}

type SessionContextValue = {
  status: SessionStatus
  user: User | null
  profile: SessionProfile | null
  account: InterviewerAccount | null
  error: string | null
  refreshAccount: () => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<SessionProfile | null>(null)
  const [account, setAccount] = useState<InterviewerAccount | null>(null)
  const [error, setError] = useState<string | null>(null)

  const applyUser = useCallback(async (nextUser: User | null) => {
    if (!nextUser) {
      clearAvailabilityProfileIdCache()
      setUser(null)
      setProfile(null)
      setAccount(null)
      setError(null)
      setStatus('anonymous')
      return
    }

    setUser(nextUser)
    setStatus('authenticated')
    try {
      let nextProfile = await getMyProfile()

      if (nextProfile.role === 'admin') {
        setProfile(nextProfile)
        setAccount(null)
        setError(null)
        return
      }

      // Claim (or reclaim soft-deleted) interviewer persona on every sign-in.
      // Soft-delete leaves Deleted/Pending rows; claim resets them so welcome shows again.
      await claimInterviewerPersona()
      nextProfile = await getMyProfile()
      setProfile(nextProfile)

      const nextAccount = await getCurrentInterviewer({ retries: 6 })
      let hydrated = nextAccount
      try {
        hydrated = await hydrateInterviewerSignupFromMetadata(nextAccount)
      } catch {
        hydrated = nextAccount
      }
      setAccount(hydrated)
      setError(null)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not load your profile.'
      setProfile(null)
      setAccount(null)
      setError(message)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    void getCurrentUser()
      .then((current) => {
        if (!cancelled) return applyUser(current)
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        const message = caught instanceof Error ? caught.message : 'Could not restore your session.'
        const lower = message.toLowerCase()
        setStatus('anonymous')
        setError(
          lower.includes('sub claim') || lower.includes('does not exist') ? null : message,
        )
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') markPasswordRecoveryPending()
      if (!cancelled) void applyUser(session?.user ?? null)
    })

    const unsubscribe = () => subscription.unsubscribe()

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [applyUser])

  const refreshAccount = useCallback(async () => {
    const current = await getCurrentUser()
    await applyUser(current)
  }, [applyUser])

  const signOut = useCallback(async () => {
    await signOutRequest()
    clearPasswordRecoveryPending()
    clearAvailabilityProfileIdCache()
    setUser(null)
    setProfile(null)
    setAccount(null)
    setError(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo<SessionContextValue>(
    () => ({ status, user, profile, account, error, refreshAccount, signOut }),
    [status, user, profile, account, error, refreshAccount, signOut],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession must be used within SessionProvider')
  return session
}
