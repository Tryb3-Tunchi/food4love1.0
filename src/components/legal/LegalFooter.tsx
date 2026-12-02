import Link from 'next/link'

// Compact links to every legal page. Shown on the waitlist page, in Settings and on the legal pages.
// The footer is also used inside client components, so it cannot know which pages are published: every page
// decides that for itself, and one that is not published yet shows a neutral "being prepared" notice.
export function LegalFooter({ className = '' }: { className?: string }) {
  const links = [
    ['/terms', 'Terms'],
    ['/privacy', 'Privacy'],
    ['/cookies', 'Cookies & privacy choices'],
    ['/community-guidelines', 'Community guidelines'],
    ['/content-policy', 'Content policy'],
    ['/copyright', 'Copyright'],
    ['/refunds', 'Refunds & cancellations'],
    ['/safety', 'Safety'],
    ['/email-consent', 'Email consent'],
  ] as const
  return (
    <nav
      aria-label="Legal"
      className={`flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs ${className}`}
    >
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          className="underline-offset-2 hover:underline"
          style={{ color: 'var(--text-3)' }}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
