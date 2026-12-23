/**
 * Navbar — minimal monochrome top bar with logo, breadcrumb, theme toggle,
 * and user avatar dropdown (Settings / API Keys, Sign Out).
 */

import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Moon, Sun, ChevronDown, Settings, Key, LogOut } from 'lucide-react'
import { useTheme } from '~/hooks/use-theme'
import { Avatar } from '~/components/Avatar'
import { KluiLogo } from '~/components/KluiLogo'
import { authClient } from '~/lib/auth-client'
import type { UserDTO } from '~/types/kanban'

interface NavbarProps {
  /** Current user, or null when unauthenticated. */
  user: UserDTO | null
  /** Optional breadcrumb items (e.g. board title). */
  breadcrumb?: { label: string; href?: string }[]
}

/**
 * Top navigation bar. Shows different content based on auth state.
 */
export function Navbar({ user, breadcrumb }: NavbarProps) {
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!dropdownOpen) return
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [dropdownOpen])

  const handleSignOut = async () => {
    await authClient.signOut()
    // Drop all cached queries so the next user never sees stale data.
    queryClient.clear()
    navigate({ to: '/login' })
  }

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-[var(--color-border)] bg-[var(--color-bg)]/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-screen-2xl items-center justify-between px-4 sm:px-6">
        {/* Left: logo + breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/"
            className="flex items-center gap-2 font-semibold text-[var(--color-fg)] hover:opacity-80 transition-opacity shrink-0"
          >
            <KluiLogo height={22} showBoardSuffix />
          </Link>

          {breadcrumb && breadcrumb.length > 0 && (
            <>
              <span className="text-[var(--color-muted)]">/</span>
              <nav className="flex items-center gap-1.5 min-w-0 text-sm">
                {breadcrumb.map((item, i) => (
                  <span key={i} className="flex items-center gap-1.5 min-w-0">
                    {i > 0 && (
                      <span className="text-[var(--color-muted)]">/</span>
                    )}
                    {item.href ? (
                      <Link
                        to={item.href}
                        className="text-[var(--color-fg-muted)] hover:text-[var(--color-fg)] truncate transition-colors"
                      >
                        {item.label}
                      </Link>
                    ) : (
                      <span className="text-[var(--color-fg)] font-medium truncate">
                        {item.label}
                      </span>
                    )}
                  </span>
                ))}
              </nav>
            </>
          )}
        </div>

        {/* Right: theme toggle + user menu */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-2 text-[var(--color-fg-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          {user && (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-[var(--color-surface-raised)] transition-colors"
                aria-expanded={dropdownOpen}
                aria-haspopup="menu"
              >
                <Avatar
                  userId={user.id}
                  name={user.name}
                  email={user.email}
                  avatarSeed={user.avatarSeed}
                  image={user.image}
                  size={28}
                />
                <ChevronDown
                  size={14}
                  className={`text-[var(--color-muted)] transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {dropdownOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-52 rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] py-1.5 shadow-xl"
                >
                  <div className="border-b border-[var(--color-border)] px-4 py-2.5 mb-1">
                    <p className="text-sm font-medium text-[var(--color-fg)] truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-[var(--color-muted)] truncate">
                      {user.email}
                    </p>
                  </div>
                  <Link
                    to="/settings"
                    onClick={() => setDropdownOpen(false)}
                    role="menuitem"
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <Settings size={15} />
                    Settings
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setDropdownOpen(false)}
                    role="menuitem"
                    className="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <Key size={15} />
                    API Keys
                  </Link>
                  <div className="my-1 border-t border-[var(--color-border)]" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    role="menuitem"
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
                  >
                    <LogOut size={15} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
