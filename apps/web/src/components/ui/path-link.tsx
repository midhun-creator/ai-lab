import { Link } from '@tanstack/react-router';
import type { ComponentProps } from 'react';

/**
 * A link to an in-app path built on the server (notifications, deadlines, feedback).
 * The router still resolves and type-checks routes at runtime; this only relaxes the
 * compile-time check for paths that arrive as data.
 */
export function PathLink({
  to,
  ...props
}: Omit<ComponentProps<typeof Link>, 'to' | 'params'> & { to: string }) {
  return <Link {...(props as ComponentProps<typeof Link>)} to={to as '/'} />;
}
