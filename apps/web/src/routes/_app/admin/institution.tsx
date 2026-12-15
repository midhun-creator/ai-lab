import type { AdminInstitution, InstitutionSettings } from '@ailab/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ConsoleHeader, Panel, StatusTag } from '@/components/admin/console';
import { FieldGrid, NumberField, SelectField, TextField, useDraft } from '@/components/admin/forms';
import { Button } from '@/components/ui/button';
import { QueryView } from '@/components/ui/query-view';
import { Skeleton } from '@/components/ui/skeleton';
import { layout, text } from '@/design/system';
import { formatDate } from '@/lib/dates';
import { adminApi, adminQueries, PERIOD_LABEL, useAdminAction } from '@/lib/admin';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/admin/institution')({
  component: InstitutionPage,
});

function InstitutionPage() {
  const q = useQuery(adminQueries.institution());
  return (
    <>
      <ConsoleHeader title="Institution" trail={[{ label: 'Institution' }]} />
      <QueryView query={q} skeleton={<Skeleton className="h-[480px] rounded-card" />}>
        {(i) => <Institution i={i} />}
      </QueryView>
    </>
  );
}

function Save({
  dirty,
  pending,
  onSave,
  onReset,
  canEdit,
}: {
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
  onReset: () => void;
  canEdit: boolean;
}) {
  if (!canEdit || !dirty) return null;
  return (
    <div className="mt-5 flex justify-end gap-2 border-t border-line-soft pt-4">
      <Button size="sm" variant="ghost" onClick={onReset}>
        Undo
      </Button>
      <Button size="sm" disabled={pending} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}

const TIMEZONES = (() => {
  try {
    return (
      (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
        'timeZone',
      ) ?? []
    );
  } catch {
    return [];
  }
})();

function Institution({ i }: { i: AdminInstitution }) {
  const ro = !i.canEdit;
  const profile = useDraft({ name: i.name, timezone: i.timezone, ...i.settings.profile });
  const academic = useDraft(i.settings.academic);
  const defaults = useDraft(i.settings.defaults);
  const saveProfile = useAdminAction(
    (v: typeof profile.draft) => adminApi.put('/institution/profile', v),
    { success: 'Institution details saved' },
  );
  const saveSection =
    <K extends 'academic' | 'defaults'>(k: K) =>
    (v: InstitutionSettings[K]) =>
      adminApi.put(`/institution/settings/${k}`, v);
  const saveAcademic = useAdminAction(saveSection('academic'), {
    success: 'Academic policies saved',
  });
  const saveDefaults = useAdminAction(saveSection('defaults'), { success: 'Defaults saved' });
  const pe = saveProfile.errors;
  const ae = saveAcademic.errors;
  const tz = TIMEZONES.includes(profile.draft.timezone)
    ? TIMEZONES
    : [profile.draft.timezone, ...TIMEZONES];

  const field = (
    k: keyof typeof profile.draft & string,
    label: string,
    extra: { type?: 'email' | 'tel' | 'url'; hint?: string } = {},
  ): ReactNode => (
    <TextField
      id={`i-${k}`}
      label={label}
      disabled={ro}
      value={String(profile.draft[k] ?? '')}
      error={pe[k]}
      onChange={(v) => profile.set(k, v as never)}
      {...extra}
    />
  );

  return (
    <div className={cn('stagger', layout.stack)}>
      {ro && (
        <p className={text.caption}>
          Institution settings are managed by the Main Admin. You can see them here.
        </p>
      )}
      <Panel
        title="Details and contact"
        description={`Institution code ${i.code}. Shown on emails, exports and the sign-in page.`}
      >
        <FieldGrid>
          {field('name', 'Name')}
          {field('shortName', 'Short name', { hint: 'e.g. GPTC Kalamassery' })}
          {field('head', 'Head of institution')}
          <SelectField
            id="i-tz"
            label="Time zone"
            disabled={ro}
            value={profile.draft.timezone}
            error={pe.timezone}
            onChange={(v) => profile.set('timezone', v)}
          >
            {tz.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </SelectField>
          {field('email', 'Office email', { type: 'email' })}
          {field('phone', 'Office phone', { type: 'tel' })}
          {field('website', 'Website', { type: 'url' })}
          {field('address', 'Address')}
          {field('city', 'City')}
          {field('state', 'State')}
          {field('postalCode', 'PIN code')}
        </FieldGrid>
        <Save
          canEdit={i.canEdit}
          dirty={profile.dirty}
          pending={saveProfile.isPending}
          onReset={profile.reset}
          onSave={() => saveProfile.mutate(profile.draft)}
        />
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="Academic policies"
          description="Applied across every course. Teachers and students see these; only admins change them."
        >
          <FieldGrid>
            <NumberField
              id="a-att"
              label="Minimum attendance (%)"
              min={0}
              max={100}
              disabled={ro}
              value={academic.draft.attendanceThreshold}
              error={ae.attendanceThreshold}
              hint="Below this a student is flagged to them and their teachers."
              onChange={(v) => academic.set('attendanceThreshold', v ?? 0)}
            />
            <NumberField
              id="a-attempts"
              label="Attempts per assignment"
              min={1}
              max={5}
              disabled={ro}
              value={academic.draft.defaultMaxAttempts}
              error={ae.defaultMaxAttempts}
              hint="Where new assignments start; teachers can change it."
              onChange={(v) => academic.set('defaultMaxAttempts', v ?? 1)}
            />
            <NumberField
              id="a-late"
              label="Late penalty per day (%)"
              min={0}
              max={100}
              disabled={ro}
              value={academic.draft.latePenaltyPerDayPct}
              error={ae.latePenaltyPerDayPct}
              hint="The late rule new assignments carry."
              onChange={(v) => academic.set('latePenaltyPerDayPct', v ?? 0)}
            />
            <NumberField
              id="a-latemax"
              label="Late penalty cap (%)"
              min={0}
              max={100}
              disabled={ro}
              value={academic.draft.maxLatePenaltyPct}
              error={ae.maxLatePenaltyPct}
              onChange={(v) => academic.set('maxLatePenaltyPct', v ?? 0)}
            />
          </FieldGrid>
          <Save
            canEdit={i.canEdit}
            dirty={academic.dirty}
            pending={saveAcademic.isPending}
            onReset={academic.reset}
            onSave={() => saveAcademic.mutate(academic.draft)}
          />
        </Panel>

        <Panel
          title="Defaults for new work"
          description="What new courses and lab experiments start with. Teachers can change them per item."
        >
          <FieldGrid>
            <SelectField
              id="d-assess"
              label="Course assessment"
              disabled={ro}
              value={defaults.draft.assessment}
              onChange={(v) => defaults.set('assessment', v as 'THEORY')}
            >
              <option value="THEORY">Theory</option>
              <option value="PRACTICAL">Practical (lab)</option>
            </SelectField>
            <SelectField
              id="d-tint"
              label="Course colour"
              disabled={ro}
              value={defaults.draft.courseTint}
              onChange={(v) => defaults.set('courseTint', v as 'sage')}
            >
              {['sage', 'lavender', 'blue', 'sand', 'clay'].map((t) => (
                <option key={t} value={t}>
                  {t[0]!.toUpperCase() + t.slice(1)}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="d-lang"
              label="Lab language"
              disabled={ro}
              value={defaults.draft.experimentLanguage}
              onChange={(v) => defaults.set('experimentLanguage', v as 'python')}
            >
              <option value="python">Python</option>
              <option value="c">C</option>
              <option value="cpp">C++</option>
              <option value="java">Java</option>
              <option value="javascript">JavaScript</option>
            </SelectField>
          </FieldGrid>
          <Save
            canEdit={i.canEdit}
            dirty={defaults.dirty}
            pending={saveDefaults.isPending}
            onReset={defaults.reset}
            onSave={() => saveDefaults.mutate(defaults.draft)}
          />
        </Panel>
      </div>

      <CalendarSummary />
    </div>
  );
}

/** The academic calendar lives in Academic structure; this shows where the institution is in it. */
function CalendarSummary() {
  const q = useQuery(adminQueries.structure());
  const years = (q.data?.years ?? []).filter((y) => y.status !== 'ARCHIVED').slice(0, 2);
  return (
    <Panel
      title="Academic calendar"
      description="Years and semester dates. Courses belong to a semester; closing and archiving a period happens in Academic structure."
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to="/admin/structure">Open calendar</Link>
        </Button>
      }
      flush
    >
      {years.length ? (
        <ul>
          {years.flatMap((y) =>
            y.semesters.map((m) => (
              <li
                key={m.id}
                className="flex items-center gap-4 border-b border-line-soft px-5 py-2.5 last:border-b-0"
              >
                <span className="w-24 shrink-0 text-sm text-ink-muted">{y.label}</span>
                <span className="min-w-0 flex-1 text-md font-medium">{m.label}</span>
                <span className={cn('hidden sm:inline', text.meta)}>
                  {formatDate(m.startsOn)} – {formatDate(m.endsOn)}
                </span>
                <StatusTag status={PERIOD_LABEL[m.status]!} />
              </li>
            )),
          )}
        </ul>
      ) : (
        <p className={cn('px-5 py-4', text.caption)}>No academic year yet.</p>
      )}
    </Panel>
  );
}
