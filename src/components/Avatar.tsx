/**
 * Avatar component — renders a custom uploaded profile picture when
 * available, otherwise a Winkfold-generated avatar with monochrome
 * styling and a graceful fallback to initials when the image fails.
 *
 * The Winkfold style pack is fetched from `GET /api/config` and cached
 * via TanStack Query. Generated avatars are rendered in grayscale with
 * a subtle contrast ring to fit the monochrome design language.
 * Custom uploaded PFPs render in full color without grayscale.
 */

import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { avatarUrlForUser, type WinkfoldStyle } from '~/lib/avatar'
import { getConfig } from '~/lib/api-client'

interface AvatarProps {
  /** User id — used as fallback seed. */
  userId: string
  /** Display name — used for initials fallback. */
  name: string
  /** Email — used as fallback seed. */
  email?: string
  /** Optional avatar seed override. */
  avatarSeed?: string | null
  /** Custom uploaded profile picture (data URL). Overrides Winkfold. */
  image?: string | null
  /** Size in pixels (width and height). */
  size?: number
  /** Additional CSS classes. */
  className?: string
}

/** Hook to get the active Winkfold style from server config. */
export function useWinkfoldStyle(): WinkfoldStyle {
  const { data } = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    staleTime: Infinity,
  })
  return (data?.winkfoldStyle as WinkfoldStyle) ?? 'stamps'
}

/**
 * Render a user avatar. Custom PFP when provided, else Winkfold.
 * Falls back to initials on image error.
 */
export function Avatar({
  userId,
  name,
  email,
  avatarSeed,
  image,
  size = 32,
  className = '',
}: AvatarProps) {
  const style = useWinkfoldStyle()
  const [errored, setErrored] = useState(false)

  // A new image/seed/user must retry rendering instead of staying stuck
  // on the initials fallback from a previous failure.
  useEffect(() => {
    setErrored(false)
  }, [image, userId, avatarSeed])

  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  if (errored) {
    return (
      <div
        className={`flex items-center justify-center rounded-full bg-[var(--color-surface-raised)] border border-[var(--color-border-strong)] text-[var(--color-fg-muted)] font-medium select-none ${className}`}
        style={{ width: size, height: size, fontSize: size * 0.4 }}
        aria-label={name}
      >
        {initials}
      </div>
    )
  }

  // Custom uploaded PFP — render in full color, no grayscale.
  if (image) {
    return (
      <img
        src={image}
        alt={name}
        width={size}
        height={size}
        onError={() => setErrored(true)}
        className={`rounded-full border border-[var(--color-border-strong)] object-cover shrink-0 ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }

  // Generated Winkfold avatar — monochrome grayscale styling.
  const url = avatarUrlForUser(
    { id: userId, email: email ?? '', avatarSeed },
    style,
  )

  return (
    <img
      src={url}
      alt={name}
      width={size}
      height={size}
      onError={() => setErrored(true)}
      className={`rounded-full border border-[var(--color-border-strong)] grayscale contrast-125 shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  )
}

/**
 * Render a stack of overlapping avatars (e.g. board members).
 */
export function AvatarStack({
  members,
  max = 4,
  size = 28,
}: {
  members: {
    userId: string
    userName: string
    avatarSeed?: string | null
    image?: string | null
  }[]
  max?: number
  size?: number
}) {
  const visible = members.slice(0, max)
  const overflow = members.length - visible.length

  return (
    <div className="flex items-center -space-x-2">
      {visible.map((m) => (
        <Avatar
          key={m.userId}
          userId={m.userId}
          name={m.userName}
          avatarSeed={m.avatarSeed}
          image={m.image}
          size={size}
          className="ring-2 ring-[var(--color-bg)]"
        />
      ))}
      {overflow > 0 && (
        <div
          className="flex items-center justify-center rounded-full bg-[var(--color-surface-raised)] border border-[var(--color-border-strong)] text-[var(--color-fg-muted)] font-medium ring-2 ring-[var(--color-bg)]"
          style={{ width: size, height: size, fontSize: size * 0.35 }}
        >
          +{overflow}
        </div>
      )}
    </div>
  )
}
