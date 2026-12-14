import { Link } from '@tanstack/react-router';
import { LogOut, Settings, ShieldCheck } from 'lucide-react';
import { UserAvatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ReactNode } from 'react';
import { menu } from '@/design/system';
import { useMe } from '@/lib/auth-context';
import { cn } from '@/lib/utils';

export function UserMenu({
  onSignOut,
  side = 'right',
  trigger,
}: {
  onSignOut: () => void;
  side?: 'right' | 'top';
  /** A custom trigger (the sidebar's account row); defaults to the avatar. */
  trigger?: ReactNode;
}) {
  const me = useMe();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <button
            className="rounded-full outline-offset-4 transition-transform active:scale-95"
            aria-label={`Account menu for ${me.user.fullName}`}
            data-dock-item=""
          >
            <span data-dock-icon="small" className="block">
              <UserAvatar name={me.user.fullName} src={me.user.avatarUrl} className="size-11" />
            </span>
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="end" className="w-72">
        <DropdownMenuLabel className="flex items-center gap-3">
          <UserAvatar name={me.user.fullName} src={me.user.avatarUrl} className="size-12" />
          <span className="min-w-0">
            <span className="block truncate text-lg font-semibold">{me.user.fullName}</span>
            <span className={cn('block truncate text-sm', menu.muted)}>{me.user.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <Settings aria-hidden /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/settings/security">
            <ShieldCheck aria-hidden /> Security and devices
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSignOut}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
