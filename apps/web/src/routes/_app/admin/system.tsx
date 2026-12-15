import type {
  AdminInstitution,
  BackupVerify,
  HealthCheck,
  InstitutionSettings,
  SystemHealth,
} from '@ailab/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import {
  HardDriveDownload,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import {
  Confirm,
  ConsoleHeader,
  DataTable,
  Dot,
  Fact,
  Ledger,
  Mono,
  Panel,
  Td,
  Th,
  Tr,
} from '@/components/admin/console';
import {
  AreaField,
  FieldGrid,
  NumberField,
  SwitchRow,
  TextField,
  useDraft,
} from '@/components/admin/forms';
import { Button } from '@/components/ui/button';
import { QueryView } from '@/components/ui/query-view';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { layout, surface, text } from '@/design/system';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { adminApi, adminQueries, useAdminAction } from '@/lib/admin';
import { cn, formatRelative } from '@/lib/utils';

type Tab = 'health' | 'data' | 'services' | 'security';

export const Route = createFileRoute('/_app/admin/system')({
  beforeLoad: ({ context }) => {
    const me = context.auth?.state.status === 'authenticated' ? context.auth.state.me : null;
    if (!me?.roles.some((r) => r.role === 'INSTITUTION_ADMIN')) throw redirect({ to: '/admin' });
  },
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab: s.tab === 'data' || s.tab === 'services' || s.tab === 'security' ? s.tab : undefined,
  }),
  component: SystemPage,
});

function SystemPage() {
  const tab = Route.useSearch().tab ?? 'health';
  const navigate = useNavigate({ from: Route.fullPath });
  const inst = useQuery(adminQueries.institution());
  return (
    <>
      <ConsoleHeader
        title="System"
        trail={[{ label: 'System' }]}
        actions={
          <Segmented
            label="Part"
            value={tab}
            onChange={(t) =>
              void navigate({ search: { tab: t === 'health' ? undefined : t }, replace: true })
            }
            options={[
              { value: 'health', label: 'Health' },
              { value: 'data', label: 'Data and backups' },
              { value: 'services', label: 'Services' },
              { value: 'security', label: 'Maintenance and security' },
            ]}
          />
        }
      />
      {tab === 'health' ? (
        <Health />
      ) : (
        <QueryView query={inst} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
          {(i) =>
            tab === 'data' ? (
              <Data i={i} />
            ) : tab === 'services' ? (
              <Services i={i} />
            ) : (
              <Security i={i} />
            )
          }
        </QueryView>
      )}
    </>
  );
}

const TONE: Record<HealthCheck['status'], 'ok' | 'bad' | 'off'> = {
  ok: 'ok',
  down: 'bad',
  not_configured: 'off',
};
const OVERALL: Record<SystemHealth['status'], string> = {
  ok: 'Everything is working',
  degraded: 'Something needs attention',
  down: 'The database is not answering',
};

function uptime(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

/* ───────────── health ───────────── */

function Health() {
  const qc = useQueryClient();
  const health = useQuery(adminQueries.health());
  const errors = useQuery(adminQueries.errors());
  const [checking, setChecking] = useState(false);
  const [clear, setClear] = useState(false);
  const clearAll = useAdminAction(() => adminApi.del<{ deleted: number }>('/system/errors'), {
    success: (r) => `${r.deleted} error${r.deleted === 1 ? '' : 's'} cleared`,
    onDone: () => setClear(false),
  });
  const recheck = async () => {
    setChecking(true);
    try {
      qc.setQueryData(
        adminQueries.health().queryKey,
        await api<SystemHealth>('/admin/system/health?fresh=1'),
      );
    } finally {
      setChecking(false);
    }
  };
  return (
    <QueryView query={health} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
      {(h) => (
        <div className={cn('stagger', layout.stack)}>
          <section className={cn(surface.cardSolid, 'flex flex-wrap items-center gap-4 p-5')}>
            <Dot
              tone={h.status === 'ok' ? 'ok' : h.status === 'degraded' ? 'warn' : 'bad'}
              className="size-3"
            />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold">{OVERALL[h.status]}</p>
              <p className={text.meta}>
                Checked {formatRelative(h.checkedAt)} · rechecks every 30 seconds while open
              </p>
            </div>
            <Button size="sm" variant="outline" disabled={checking} onClick={() => void recheck()}>
              <RefreshCw className={cn(checking && 'animate-spin')} aria-hidden />
              Check now
            </Button>
          </section>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Panel title="Services" flush>
              <DataTable
                head={
                  <>
                    <Th>Service</Th>
                    <Th>State</Th>
                    <Th className="text-right">Response</Th>
                    <Th>Detail</Th>
                  </>
                }
              >
                {h.checks.map((c) => (
                  <Tr key={c.key}>
                    <Td className="font-medium">{c.label}</Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        <Dot tone={TONE[c.status]} />
                        {c.status === 'ok'
                          ? 'Working'
                          : c.status === 'down'
                            ? 'Not answering'
                            : 'Not set up'}
                      </span>
                    </Td>
                    <Td className="text-right tabular">
                      {c.latencyMs === null ? '—' : `${c.latencyMs} ms`}
                    </Td>
                    <Td className="whitespace-normal text-ink-muted">{c.detail}</Td>
                  </Tr>
                ))}
              </DataTable>
            </Panel>
            <Panel title="Server">
              <dl className="grid grid-cols-2 gap-4">
                <Fact label="Running for">{uptime(h.runtime.uptimeSec)}</Fact>
                <Fact label="Memory">{h.runtime.memoryMb} MB</Fact>
                <Fact label="Node.js">{h.runtime.node}</Fact>
                <Fact label="Mode">{h.runtime.environment}</Fact>
                <Fact label="Database size">{h.database.sizeMb} MB</Fact>
                <Fact label="Errors, 24 h">{h.errors24h}</Fact>
              </dl>
              <p className={cn('mt-4', text.meta)}>
                Database version <Mono>{h.runtime.latestMigration ?? 'unknown'}</Mono>
              </p>
            </Panel>
          </div>
          <Panel
            title="Server errors"
            description="Failures the server hit while answering someone (newest first). Quote the trace id when reporting one."
            actions={
              !!errors.data?.length && (
                <Button size="sm" variant="ghost" onClick={() => setClear(true)}>
                  <Trash2 aria-hidden />
                  Clear
                </Button>
              )
            }
            flush
          >
            <QueryView query={errors} skeleton={<Skeleton className="m-5 h-40 rounded-tile" />}>
              {(rows) =>
                rows.length ? (
                  <DataTable
                    className="max-h-[420px] overflow-y-auto"
                    head={
                      <>
                        <Th>When</Th>
                        <Th>Request</Th>
                        <Th>Status</Th>
                        <Th>Message</Th>
                        <Th>Trace</Th>
                      </>
                    }
                  >
                    {rows.map((e) => (
                      <Tr key={e.id}>
                        <Td className="text-ink-muted">{formatDateTime(e.at)}</Td>
                        <Td>
                          <Mono>
                            {e.method} {e.path}
                          </Mono>
                        </Td>
                        <Td className="text-danger">{e.status}</Td>
                        <Td className="max-w-md truncate" title={e.message}>
                          {e.message}
                        </Td>
                        <Td>
                          <Mono className="text-ink-faint">{e.traceId?.slice(0, 12) ?? '—'}</Mono>
                        </Td>
                      </Tr>
                    ))}
                  </DataTable>
                ) : (
                  <p className={cn('px-5 py-4', text.caption)}>No server errors recorded.</p>
                )
              }
            </QueryView>
          </Panel>
          <Panel title="Largest tables" flush>
            <DataTable
              head={
                <>
                  <Th>Table</Th>
                  <Th className="text-right">Rows (approx.)</Th>
                </>
              }
            >
              {h.database.tables.map((t) => (
                <Tr key={t.name}>
                  <Td>
                    <Mono>{t.name}</Mono>
                  </Td>
                  <Td className="text-right tabular">{t.rows.toLocaleString()}</Td>
                </Tr>
              ))}
            </DataTable>
          </Panel>
          <Confirm
            open={clear}
            onOpenChange={setClear}
            title="Clear the error list?"
            description="Removes every recorded server error. The audit log is not touched."
            confirmLabel="Clear errors"
            pending={clearAll.isPending}
            onConfirm={() => clearAll.mutate(undefined)}
          />
        </div>
      )}
    </QueryView>
  );
}

/* ───────────── data, backups, retention, recovery ───────────── */

function Data({ i }: { i: AdminInstitution }) {
  const storage = useQuery(adminQueries.storage());
  const backups = useQuery(adminQueries.backups());
  const preview = useQuery(adminQueries.retention());
  const recovery = useQuery(adminQueries.recovery());
  const [verified, setVerified] = useState<Record<string, BackupVerify>>({});
  const [run, setRun] = useState(false);
  const retention = useDraft(i.settings.retention);
  const saveRetention = useAdminAction(
    (v: InstitutionSettings['retention']) => adminApi.put('/institution/settings/retention', v),
    { success: 'Retention saved' },
  );
  const verify = useAdminAction(
    (name: string) =>
      adminApi.post<BackupVerify>(`/system/backups/${encodeURIComponent(name)}/verify`),
    {
      success: (r) =>
        r.ok ? `${r.name}: every file matches` : `${r.name}: some files don’t match`,
      onDone: (r) => setVerified((v) => ({ ...v, [r.name]: r })),
    },
  );
  const cleanup = useAdminAction(
    () =>
      adminApi.post<{ sessions: number; notifications: number; errors: number }>(
        '/system/retention/run',
      ),
    {
      success: (r) =>
        `Removed ${r.sessions} sign-ins, ${r.notifications} notifications, ${r.errors} errors`,
      onDone: () => setRun(false),
    },
  );
  const restore = useAdminAction(
    (v: { path: string; body: unknown; label: string }) => adminApi.put(v.path, v.body),
    {
      success: (_, v) => `${v.label} restored`,
    },
  );
  const e = saveRetention.errors;
  return (
    <div className={cn('stagger', layout.stack)}>
      <QueryView query={storage} skeleton={<Skeleton className="h-28 rounded-card" />}>
        {(s) => (
          <Ledger
            items={[
              { label: 'Files stored', value: s.files.toLocaleString() },
              { label: 'Space used', value: `${s.totalMb} MB` },
              ...s.byPurpose.slice(0, 3).map((p) => ({
                label: p.purpose.toLowerCase().replace(/_/g, ' '),
                value: `${p.mb} MB`,
                hint: `${p.files} files`,
              })),
              {
                label: 'Bucket',
                value: s.reachable ? 'Reachable' : 'Not reachable',
                hint: `${s.bucket} · ${s.endpoint}`,
              },
            ]}
          />
        )}
      </QueryView>

      <Panel
        title="Backups"
        description="Made on the server with “pnpm backup” (database dump and stored files). Verify checks each file against its manifest."
        flush
      >
        <QueryView query={backups} skeleton={<Skeleton className="m-5 h-32 rounded-tile" />}>
          {(b) =>
            !b.available ? (
              <p className={cn('px-5 py-4', text.caption)}>
                No backup folder at <Mono>{b.directory}</Mono>. Run <Mono>pnpm backup</Mono> on the
                server; see docs/platform.md.
              </p>
            ) : b.backups.length ? (
              <DataTable
                head={
                  <>
                    <Th>Backup</Th>
                    <Th>Made</Th>
                    <Th>Database version</Th>
                    <Th className="text-right">Size</Th>
                    <Th>Check</Th>
                  </>
                }
              >
                {b.backups.map((x) => {
                  const v = verified[x.name];
                  const mb = x.files.reduce((n, f) => n + f.bytes, 0) / 1048576;
                  return (
                    <Tr key={x.name}>
                      <Td>
                        <Mono>{x.name}</Mono>
                      </Td>
                      <Td className="text-ink-muted">
                        {x.createdAt ? formatDateTime(x.createdAt) : '—'}
                      </Td>
                      <Td>
                        <Mono>{x.latestMigration ?? '—'}</Mono>
                      </Td>
                      <Td className="text-right tabular">{mb.toFixed(1)} MB</Td>
                      <Td>
                        {v ? (
                          <span
                            className={cn(
                              'flex items-center gap-2',
                              v.ok ? 'text-success' : 'text-danger',
                            )}
                            title={v.files.map((f) => `${f.name}: ${f.detail}`).join('\n')}
                          >
                            <Dot tone={v.ok ? 'ok' : 'bad'} />
                            {v.ok ? 'Intact' : 'Damaged'}
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={verify.isPending}
                            onClick={() => verify.mutate(x.name)}
                          >
                            <ShieldCheck aria-hidden />
                            Verify
                          </Button>
                        )}
                      </Td>
                    </Tr>
                  );
                })}
              </DataTable>
            ) : (
              <p className={cn('px-5 py-4', text.caption)}>No backups yet in {b.directory}.</p>
            )
          }
        </QueryView>
        <p className={cn('border-t border-line-soft px-5 py-3', text.meta)}>
          Restoring a backup replaces live data, so it is done on the server with{' '}
          <Mono>pnpm restore</Mono>, never from the browser.
        </p>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="Data retention"
          description="Old housekeeping data is removed after these periods. Coursework, grades and the audit log are never removed."
        >
          <FieldGrid>
            <NumberField
              id="r-sess"
              label="Ended sign-ins (days)"
              min={7}
              max={3650}
              value={retention.draft.sessionsDays}
              error={e.sessionsDays}
              onChange={(v) => retention.set('sessionsDays', v ?? 90)}
            />
            <NumberField
              id="r-notif"
              label="Read notifications (days)"
              min={7}
              max={3650}
              value={retention.draft.notificationsDays}
              error={e.notificationsDays}
              onChange={(v) => retention.set('notificationsDays', v ?? 180)}
            />
            <NumberField
              id="r-err"
              label="Server errors (days)"
              min={1}
              max={365}
              value={retention.draft.errorsDays}
              error={e.errorsDays}
              onChange={(v) => retention.set('errorsDays', v ?? 30)}
            />
          </FieldGrid>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
            <span className={text.meta}>
              {preview.data
                ? `Due now: ${preview.data.sessions} sign-ins, ${preview.data.notifications} notifications, ${preview.data.errors} errors`
                : 'Counting…'}
            </span>
            <span className="flex gap-2">
              {retention.dirty && (
                <Button
                  size="sm"
                  disabled={saveRetention.isPending}
                  onClick={() => saveRetention.mutate(retention.draft)}
                >
                  Save
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={retention.dirty}
                onClick={() => setRun(true)}
              >
                <HardDriveDownload aria-hidden />
                Clean up now
              </Button>
            </span>
          </div>
        </Panel>

        <Panel
          title="Recovery"
          description="Archived and suspended records. Restoring brings them back exactly as they were."
          flush
        >
          <QueryView query={recovery} skeleton={<Skeleton className="m-5 h-40 rounded-tile" />}>
            {(r) => {
              const items = [
                ...r.users.map((u) => ({
                  id: u.id,
                  label: u.fullName,
                  kind: 'Account',
                  since: u.since,
                  path: `/users/${u.id}/status`,
                  body: { status: 'ACTIVE', reason: '' },
                })),
                ...r.departments.map((d) => ({
                  ...d,
                  kind: 'Department',
                  path: `/departments/${d.id}/active`,
                  body: { active: true },
                })),
                ...r.programs.map((d) => ({
                  ...d,
                  kind: 'Program',
                  path: `/programs/${d.id}/active`,
                  body: { active: true },
                })),
                ...r.batches.map((d) => ({
                  ...d,
                  kind: 'Class',
                  path: `/batches/${d.id}/active`,
                  body: { active: true },
                })),
              ].sort((a, b) => b.since.localeCompare(a.since));
              return items.length ? (
                <ul className="max-h-80 overflow-y-auto">
                  {items.map((x) => (
                    <li
                      key={`${x.kind}-${x.id}`}
                      className={cn('flex items-center gap-3 px-5 py-2.5', surface.divider)}
                    >
                      <span className="w-24 shrink-0 text-sm text-ink-muted">{x.kind}</span>
                      <span className="min-w-0 flex-1 truncate text-md">{x.label}</span>
                      <span className={cn('hidden sm:inline', text.meta)}>
                        {formatRelative(x.since)}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={restore.isPending}
                        onClick={() =>
                          restore.mutate({ path: x.path, body: x.body, label: x.label })
                        }
                      >
                        <RotateCcw aria-hidden />
                        Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn('px-5 py-4', text.caption)}>Nothing archived.</p>
              );
            }}
          </QueryView>
        </Panel>
      </div>
      <Confirm
        open={run}
        onOpenChange={setRun}
        title="Clean up now?"
        description="Deletes the ended sign-ins, read notifications and server errors older than the periods above. Coursework, grades and the audit log are untouched."
        confirmLabel="Clean up"
        pending={cleanup.isPending}
        onConfirm={() => cleanup.mutate(undefined)}
      />
    </div>
  );
}

/* ───────────── services: integrations and email ───────────── */

function Services({ i }: { i: AdminInstitution }) {
  const integ = useDraft(i.settings.integrations);
  const email = useDraft(i.settings.email);
  const [results, setResults] = useState<Record<string, HealthCheck>>({});
  const saveInteg = useAdminAction(
    (v: InstitutionSettings['integrations']) =>
      adminApi.put('/institution/settings/integrations', v),
    { success: 'Addresses saved' },
  );
  const saveEmail = useAdminAction(
    (v: InstitutionSettings['email']) => adminApi.put('/institution/settings/email', v),
    { success: 'Email settings saved' },
  );
  const test = useAdminAction(
    (kind: 'ai' | 'execution') => adminApi.post<HealthCheck>('/system/integrations/test', { kind }),
    {
      onDone: (r, kind) => {
        setResults((x) => ({ ...x, [kind]: r }));
        if (r.status === 'ok') toast.success(`${r.label} answered in ${r.latencyMs} ms`);
        else toast.error(`${r.label}: ${r.detail}`);
      },
    },
  );
  const mail = useAdminAction(() => adminApi.post<{ to: string }>('/system/email/test'), {
    success: (r) => `Test email sent to ${r.to}`,
  });
  const gateways = [
    {
      kind: 'ai' as const,
      key: 'aiGatewayUrl' as const,
      label: 'AI gateway',
      hint: 'Answers the AI tutor.',
      env: i.environment.aiGatewayFromEnv,
    },
    {
      kind: 'execution' as const,
      key: 'executionGatewayUrl' as const,
      label: 'Code execution gateway',
      hint: 'Runs students’ lab code.',
      env: i.environment.executionGatewayFromEnv,
    },
  ];
  return (
    <div className={cn('stagger grid gap-5 xl:grid-cols-2')}>
      <Panel
        title="Integrations"
        description="Where the server reaches the AI and code-execution services. Empty uses the server’s configuration."
      >
        <div className="grid gap-5">
          {gateways.map((g) => {
            const r = results[g.kind];
            return (
              <div key={g.kind} className="grid gap-2">
                <TextField
                  id={g.key}
                  label={g.label}
                  type="url"
                  placeholder={g.env ? 'Using the server’s configuration' : 'Not set up'}
                  value={integ.draft[g.key]}
                  error={saveInteg.errors[g.key]}
                  hint={g.hint}
                  onChange={(v) => integ.set(g.key, v)}
                />
                <div className="flex items-center gap-3">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={test.isPending || integ.dirty}
                    onClick={() => test.mutate(g.kind)}
                  >
                    Test connection
                  </Button>
                  {r && (
                    <span className="flex items-center gap-2 text-md">
                      <Dot tone={TONE[r.status]} />
                      {r.detail}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {integ.dirty && (
          <div className="mt-4 flex justify-end gap-2 border-t border-line-soft pt-4">
            <Button size="sm" variant="ghost" onClick={integ.reset}>
              Undo
            </Button>
            <Button
              size="sm"
              disabled={saveInteg.isPending}
              onClick={() => saveInteg.mutate(integ.draft)}
            >
              Save addresses
            </Button>
          </div>
        )}
      </Panel>

      <Panel
        title="Email"
        description="Sign-in codes and password resets. The mail server itself is set on the server (SMTP)."
      >
        <dl className="mb-5 grid grid-cols-2 gap-4">
          <Fact label="Mail server">{i.environment.smtpHost || 'Not set'}</Fact>
          <Fact label="Sends from">{i.environment.mailFrom || '—'}</Fact>
        </dl>
        <FieldGrid>
          <TextField
            id="m-name"
            label="Sender name"
            value={email.draft.fromName}
            error={saveEmail.errors.fromName}
            onChange={(v) => email.set('fromName', v)}
          />
          <TextField
            id="m-reply"
            label="Replies go to (optional)"
            type="email"
            value={email.draft.replyTo}
            error={saveEmail.errors.replyTo}
            onChange={(v) => email.set('replyTo', v)}
          />
        </FieldGrid>
        <div className="mt-4 flex justify-end gap-2 border-t border-line-soft pt-4">
          <Button
            size="sm"
            variant="outline"
            disabled={mail.isPending || email.dirty}
            onClick={() => mail.mutate(undefined)}
          >
            <Mail aria-hidden />
            Send me a test
          </Button>
          {email.dirty && (
            <Button
              size="sm"
              disabled={saveEmail.isPending}
              onClick={() => saveEmail.mutate(email.draft)}
            >
              Save
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}

/* ───────────── maintenance and security operations ───────────── */

function Security({ i }: { i: AdminInstitution }) {
  const m = useDraft(i.settings.maintenance);
  const [confirmMaint, setConfirmMaint] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const save = useAdminAction(
    (v: InstitutionSettings['maintenance']) => adminApi.put('/institution/settings/maintenance', v),
    {
      success: (_, v) =>
        v.enabled
          ? 'Maintenance on: only admins can use the app'
          : 'Maintenance off: everyone is back',
      onDone: () => setConfirmMaint(false),
    },
  );
  const out = useAdminAction(
    () => adminApi.post<{ revoked: number }>('/system/sign-out-everyone'),
    {
      success: (r) => `${r.revoked} sign-in${r.revoked === 1 ? '' : 's'} ended`,
      onDone: () => setEveryone(false),
    },
  );
  const turningOn = m.draft.enabled && !i.settings.maintenance.enabled;
  return (
    <div className={cn('stagger grid gap-5 xl:grid-cols-2')}>
      <Panel
        title="Maintenance mode"
        description="While on, students and teachers see your message instead of the app. Admins keep working."
      >
        <SwitchRow
          id="maint"
          label={i.settings.maintenance.enabled ? 'Maintenance is on' : 'Maintenance is off'}
          description="Takes effect on everyone’s next action."
          checked={m.draft.enabled}
          onChange={(v) => m.set('enabled', v)}
        />
        <div className="mt-3">
          <AreaField
            id="maint-msg"
            label="Message shown to people"
            value={m.draft.message}
            error={save.errors.message}
            onChange={(v) => m.set('message', v)}
          />
        </div>
        {m.dirty && (
          <div className="mt-4 flex justify-end gap-2 border-t border-line-soft pt-4">
            <Button size="sm" variant="ghost" onClick={m.reset}>
              Undo
            </Button>
            <Button
              size="sm"
              variant={turningOn ? 'danger' : 'default'}
              onClick={() => (turningOn ? setConfirmMaint(true) : save.mutate(m.draft))}
            >
              <Wrench aria-hidden />
              {turningOn ? 'Turn on maintenance' : 'Save'}
            </Button>
          </div>
        )}
      </Panel>
      <Panel title="Emergency" description="For a suspected leak of passwords or a stolen device.">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Sign out everyone</p>
            <p className={text.caption}>
              Ends every sign-in on every device except this one. People sign in again with their
              passwords.
            </p>
          </div>
          <Button size="sm" variant="danger" onClick={() => setEveryone(true)}>
            <LogOut aria-hidden />
            Sign out everyone
          </Button>
        </div>
        <p className={cn('mt-5 border-t border-line-soft pt-4', text.meta)}>
          Password rules and how long sign-ins last are in Access and roles.
        </p>
      </Panel>
      <Confirm
        open={confirmMaint}
        onOpenChange={setConfirmMaint}
        title="Turn on maintenance?"
        description="Students and teachers are stopped at their next action, including anyone mid-exam or mid-lab. Only do this when the app must be closed."
        confirmLabel="Turn on"
        danger
        pending={save.isPending}
        onConfirm={() => save.mutate(m.draft)}
      />
      <Confirm
        open={everyone}
        onOpenChange={setEveryone}
        title="Sign out everyone?"
        description="Every student, teacher and admin is signed out now, except you on this device. Anyone mid-exam has to sign in again."
        confirmLabel="Sign out everyone"
        danger
        pending={out.isPending}
        onConfirm={() => out.mutate(undefined)}
      />
    </div>
  );
}
