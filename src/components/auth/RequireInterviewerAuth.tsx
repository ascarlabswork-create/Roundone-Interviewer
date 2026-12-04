import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isAccountDeletedFlag } from '../../lib/accountDeletedBanner.ts'
import { isInPasswordRecoveryFlow } from '../../lib/authRecovery.ts'
import { ADMIN_HOME } from '../../lib/nextPath.ts'
import { ACCOUNT_DELETED_LOGIN_PATH } from '../../services/accountDeletion.ts'
import { PASSWORD_RESET_PATH } from '../../services/auth.ts'
import { useSession } from '../../state/session.tsx'
import { ErrorState, Skeleton } from '../ui/primitives.tsx'

function GateSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
      <Skeleton className="h-12" />
      <Skeleton className="h-64" />
    </div>
  )
}

export function RequireInterviewerAuth() {
  const { status, user, profile, account, error, refreshAccount } = useSession()
  const location = useLocation()

  if (status === 'loading') return <GateSkeleton />

  if (!user) {
    if (isAccountDeletedFlag(null)) {
      return <Navigate to={ACCOUNT_DELETED_LOGIN_PATH} replace />
    }
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`/interviewer/login?next=${encodeURIComponent(next)}`} replace />
  }

  // Recovery session is authenticated, but the app stays locked until a new password is set.
  if (isInPasswordRecoveryFlow() && location.pathname !== PASSWORD_RESET_PATH) {
    return <Navigate to={PASSWORD_RESET_PATH} replace />
  }

  // Use session profile — avoid an extra getMyProfile round-trip on every nav click.
  if (profile?.role === 'admin') {
    return <Navigate to={ADMIN_HOME} replace />
  }

  if (!account) {
    if (error) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <ErrorState
            title="Could not load your interviewer profile"
            body={error}
            onRetry={() => void refreshAccount()}
          />
        </div>
      )
    }
    return <GateSkeleton />
  }

  return <Outlet />
}
