import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { ConsoleIndex } from '@/components/admin/console';
import { adminConsole } from '@/design/system';

/**
 * The admin console (docs/admin.md): its own index of sections beside the work. Only
 * institution and department admins get in; the API checks every request again.
 */
export const Route = createFileRoute('/_app/admin')({
  beforeLoad: ({ context }) => {
    const me = context.auth?.state.status === 'authenticated' ? context.auth.state.me : null;
    if (!me?.roles.some((r) => r.role === 'INSTITUTION_ADMIN' || r.role === 'DEPARTMENT_ADMIN'))
      throw redirect({ to: '/' });
  },
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <div className={adminConsole.frame}>
      <ConsoleIndex />
      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
