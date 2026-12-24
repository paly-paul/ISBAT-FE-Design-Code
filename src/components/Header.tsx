'use client'
import React, { useState, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { logout } from '@/lib/auth'
import { clearSessionIdentity, getSessionIdentity, SessionIdentity } from '@/lib/session'
import NotificationBellList from './NotificationBellList'
import { useMarkNotificationRead, useUnreadCount } from '@/hooks/useNotifications'
import { notificationHref, NotificationItem } from '@/lib/api/notifications'
import { endNotificationsSession } from '@/lib/notificationsHub'
import { timeAgo } from '@/lib/date'
import { HeaderDownloads } from '@/components/HeaderDownloads'
import { HelpPanel, helpRouteFor } from '@/components/HelpPanel'
import { closePageHelp, usePageHelpOpen } from '@/lib/pageHelp'
import { useCurrentAcademicIntake, useCurrentAdmissionIntake } from '@/hooks/academic/useIntakes'
import { useMyProfile } from '@/hooks/users/useMyProfile'
import { useHomePage } from '@/hooks/users/useMenu'
import { sameOriginApiUrl } from '@/lib/apiFileUrl'
import { allowUnload, guardLeave } from '@/lib/leaveGuard'

interface HeaderProps {
  panelOpen: boolean
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>
  profileOpen: boolean
  setProfileOpen: React.Dispatch<React.SetStateAction<boolean>>
  profileRef: React.RefObject<HTMLDivElement>
  displayName?: string
}

const MODULE_CONFIG: Record<string, { label: string; icon: string; pillClass: string }> = {
  academic: { label: 'Academic', icon: 'lni-graduation', pillClass: 'acad' },
  assessment: { label: 'Assessment', icon: 'lni-pencil-alt', pillClass: 'adm' },
  attendance: { label: 'Attendance', icon: 'lni-alarm-clock', pillClass: 'home' },
  admission: { label: 'Admission', icon: 'lni-clipboard', pillClass: 'adm' },
  finance: { label: 'Finance', icon: 'lni-dollar', pillClass: 'acad' },
  student: { label: 'Student', icon: 'lni-user', pillClass: 'home' },
  employee: { label: 'Employee', icon: 'lni-briefcase', pillClass: 'adm' },
  config: { label: 'Configuration', icon: 'lni-cog', pillClass: 'home' },
  'activity-log': { label: 'Activity Log', icon: 'lni-list', pillClass: 'home' },
  analytics: { label: 'Analytics', icon: 'lni-bar-chart', pillClass: 'home' },
  profile: { label: 'Profile', icon: 'lni-user', pillClass: 'home' },
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase()
}

// No made-up name when the session hasn't supplied one — the avatar falls
// back to a plain user icon and the name is simply left out.
export function Header({ panelOpen, setPanelOpen, profileOpen, setProfileOpen, profileRef, displayName }: HeaderProps) {
  const pathname = usePathname()
  const moduleKey = pathname ? pathname.split('/').filter(Boolean)[0] || 'academic' : 'academic'
  const currentModule = MODULE_CONFIG[moduleKey] || { label: 'Academic', icon: 'lni-graduation', pillClass: 'acad' }

  const [mounted, setMounted] = useState(false)
  const [sessionIdentity, setSessionIdentityState] = useState<SessionIdentity | null>(null)

  useEffect(() => {
    setMounted(true)
    setSessionIdentityState(getSessionIdentity())
  }, [])

  const { data: myProfile } = useMyProfile()
  // An expired photo link falls back to initials; a new link (photo change,
  // or the profile page fetching a fresh one) gets another chance.
  const [brokenPhotoUrl, setBrokenPhotoUrl] = useState<string | null>(null)
  const rawPhotoUrl = myProfile?.photoUrl && myProfile.photoUrl !== brokenPhotoUrl ? myProfile.photoUrl : null
  const photoUrl = sameOriginApiUrl(rawPhotoUrl)

  const name =
    sessionIdentity?.employeeName ||
    sessionIdentity?.displayName ||
    myProfile?.empName ||
    displayName?.trim() ||
    ''
  const initials = initialsOf(name)

  const designation = sessionIdentity?.designation?.trim() || myProfile?.account?.userTypeName?.trim() || ''
  const department = sessionIdentity?.department?.trim() || ''

  const roleParts = [designation, department || (designation ? '' : currentModule.label)].filter(Boolean)
  const roleSubtitle = roleParts.length > 0 ? roleParts.join(' · ') : 'System Admin · Academic'
  const [signingOut, setSigningOut] = useState(false)
  const queryClient = useQueryClient()
  const router = useRouter()
  // Logo goes to the user's first accessible page (the Academic dashboard was removed).
  const homeHref = useHomePage()

  // The intakes flagged current (academic) and current admission in Intake
  // Master — each left out of the header until it loads (or if none is
  // flagged) rather than showing a hardcoded one.
  const { data: currentIntake } = useCurrentAcademicIntake()
  const { data: currentAdmissionIntake } = useCurrentAdmissionIntake()

  const { data: unreadCount = 0 } = useUnreadCount()
  const markRead = useMarkNotificationRead()

  // Hover preview — clicking the bell itself always navigates straight to
  // /notifications; hovering shows a quick preview instead. Backed by
  // useNotificationsPreview, which is NOT fetched on hover — see that hook's
  // comment for why (an earlier version fetched on every mouseenter, which
  // showed up as an unwanted poll in the network tab).
  const [bellOpen, setBellOpen] = useState(false)

  // Page help: the panel is rendered here (once, for every page) and opened
  // from the page's own "How this page works" button (PageHelpButton). It
  // follows navigation, and closes on a page without help.
  const helpRoute = helpRouteFor(pathname)
  const helpOpen = usePageHelpOpen()
  useEffect(() => { if (!helpRoute) closePageHelp() }, [helpRoute])

  function openNotification(n: NotificationItem) {
    if (!n.isRead) markRead.mutate(n.notificationGuid)
    setBellOpen(false)
    guardLeave(() => router.push(notificationHref(n)))
  }

  // Every way out of the page here asks first when a form has unsaved
  // input (lib/leaveGuard).
  function go(href: string) {
    guardLeave(() => router.push(href))
  }

  function handleSignOut(e: React.MouseEvent) {
    e.stopPropagation()
    guardLeave(signOut, 'signout')
  }

  async function signOut() {
    setSigningOut(true)
    try {
      await logout()
    } catch {
      // Ignore — still sign the user out locally even if the API call fails.
    } finally {
      clearSessionIdentity()
      // A stale hub connection keeps receiving pushes for this user until
      // the cookie expires — must run on logout, not just tab close (see
      // notificationsHub.ts). Also resets the "already started" guard so a
      // different user logging in later in this same tab gets a genuine
      // fresh count-then-connect sequence rather than finding it a no-op.
      endNotificationsSession()
      // The full reload below also drops the QueryClient, but clear it first
      // so nothing cached (menu, employees, ...) is served in the moment
      // before the page unloads.
      queryClient.clear()
      // A full page load, replacing this entry: the signed-in page leaves
      // history and the app's in-memory state is thrown away, so Back /
      // Forward after logout can't bring back a saved signed-in screen.
      // Straight to the staff sign-in form, not the portal selector — every
      // screen with this header is staff-facing.
      allowUnload() // already confirmed through "Discard & sign out"
      window.location.replace('/login/staff')
    }
  }

  return (
    <>
    <header className="hdr">
      <div className="hdr-brand bg-bg">
        <button className="hdr-menu-btn" onClick={() => setPanelOpen(p => !p)} aria-label="Toggle menu">
          <i className={`lni ${panelOpen ? 'lni-close' : 'lni-menu'}`}></i>
        </button>
      </div>
      <div className="hdr-body">
        {/* University logo (same artwork as the login screens' PanelA) →
            the app's landing page. Header is shared across every module
            layout (Academic, Finance, Employee, ...), so there's no single
            "current module's dashboard" to send this to — Academic's
            dashboard is the closest thing this app has to a home screen. */}
        <button className="hdr-logo-btn" onClick={() => { if (homeHref) go(homeHref) }} aria-label="ISBAT University — go to home page" title="Home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="hdr-logo" src="/isbat-university-logo.png" alt="" width={768} height={252} />
        </button>
        <div className="hdr-right">
          {currentIntake && (
            <div className="hdr-intake" title="Current academic intake">
              <span className="hdr-intake-lbl">Academic</span> {currentIntake.description} ({currentIntake.intakeCode})
            </div>
          )}
          {currentAdmissionIntake && (
            <div className="hdr-intake" title="Current admission intake">
              <span className="hdr-intake-lbl">Admission</span> {currentAdmissionIntake.description} ({currentAdmissionIntake.intakeCode})
            </div>
          )}
          <HeaderDownloads />
          <div
            className="hdr-bell-wrap"
            onMouseEnter={() => setBellOpen(true)}
            onMouseLeave={() => setBellOpen(false)}
          >
            <button
              className={`hdr-bell${unreadCount > 0 ? ' has-unread' : ''}`}
              onClick={() => go('/notifications')}
              aria-label={unreadCount > 0 ? `Notifications — ${unreadCount} unread` : 'Notifications'}
              title="Notifications"
            >
              <i className="lni lni-alarm"></i>
              {unreadCount > 0 && <span className="hdr-bell-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>

            {/* Fetch-free — reads whatever useNotificationsPreview already has
                cached, no request fired on hover-in; scrolling the list loads
                more. No search box here
                either (the per-keystroke version of the same problem); full
                search lives on /notifications. */}
            {bellOpen && (
              <div className="hdr-bell-dropdown">
                <div className="hdr-bell-dropdown-inner">
                  <div className="hdr-bell-dropdown-hdr">
                    <span>Notifications</span>
                    {unreadCount > 0 && <span className="badge badge-blue">{unreadCount} new</span>}
                  </div>
                  <NotificationBellList onOpen={openNotification} />
                  <button className="hdr-bell-dropdown-viewall" onClick={() => { setBellOpen(false); go('/notifications') }}>
                    View all notifications <i className="lni lni-arrow-right"></i>
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="hdr-user" ref={profileRef} onClick={() => setProfileOpen(p => !p)} suppressHydrationWarning>
            <div className="hdr-avatar" suppressHydrationWarning>
              {mounted && photoUrl
                ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', objectPosition: 'center 20%' }} onError={() => setBrokenPhotoUrl(rawPhotoUrl)} />
                : (mounted && initials ? initials : <i className="lni lni-user"></i>)}
            </div>
            {mounted && name && <span suppressHydrationWarning>{name}</span>}
            {profileOpen && (
              <div className="profile-dropdown">
                <div className="profile-dropdown-info">
                  {name && <div className="profile-dropdown-name">{name}</div>}
                  <div className="profile-dropdown-role">{roleSubtitle}</div>
                </div>
                <div className="profile-dropdown-divider" />
                <button
                  className="profile-dropdown-link"
                  onClick={() => { setProfileOpen(false); go('/profile') }}
                >
                  <i className="lni lni-user"></i> Profile
                </button>
                <div className="profile-dropdown-divider" />
                <button
                  className="profile-dropdown-signout"
                  onClick={handleSignOut}
                  disabled={signingOut}
                >
                  <i className="lni lni-exit"></i> {signingOut ? 'Signing out…' : 'Sign Out'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
    {helpOpen && helpRoute && <HelpPanel key={helpRoute} route={helpRoute} />}
    </>
  )
}
