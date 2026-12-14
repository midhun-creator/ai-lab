import { createFileRoute } from '@tanstack/react-router';
import { Check, Sparkles } from 'lucide-react';
import { replayIntro } from '@/components/shell/intro';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Well,
} from '@/components/ui/card';
import { DetailList } from '@/components/ui/detail-list';
import { Segmented } from '@/components/ui/segmented';
import { SettingRow } from '@/components/ui/setting-row';
import { Switch } from '@/components/ui/switch';
import { layout, text } from '@/design/system';
import { useMe } from '@/lib/auth-context';
import { ACCENTS, prefersReducedMotion, setPreferences, usePreferences } from '@/lib/preferences';
import { primaryRoleLabel } from '@/lib/roles';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_app/settings/')({
  component: AppearancePage,
});

function AppearancePage() {
  const prefs = usePreferences();
  const me = useMe();
  const reduced =
    prefs.motion === 'reduced' || (prefs.motion === 'system' && prefersReducedMotion());

  return (
    <div className={cn('stagger', layout.stack)}>
      <div className={cn('grid grid-cols-1 lg:grid-cols-2', layout.gap)}>
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Saved in this browser</CardDescription>
          </CardHeader>
          <CardContent className="pb-3">
            <SettingRow label="Theme" description="System follows your device's appearance">
              <Segmented
                label="Theme"
                value={prefs.theme}
                onChange={(theme) => setPreferences({ theme })}
                options={[
                  { value: 'system', label: 'System' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </SettingRow>

            <SettingRow
              id="accent-label"
              label="Accent"
              description="Bars, rings, the logo and toggles"
            >
              <div role="radiogroup" aria-labelledby="accent-label" className="flex gap-2.5">
                {ACCENTS.map((a) => {
                  const selected = prefs.accent === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={a.label}
                      title={a.label}
                      onClick={() => setPreferences({ accent: a.id })}
                      className={cn(
                        'grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-[box-shadow,transform] duration-[var(--dur-micro)] hover:scale-110',
                        selected && 'ring-2',
                      )}
                      style={{ backgroundColor: a.color, ['--tw-ring-color' as string]: a.color }}
                    >
                      {selected && (
                        <Check
                          className="size-4 text-primary-foreground"
                          strokeWidth={3}
                          aria-hidden
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow
              label="Glass"
              description="Glass surfaces for cards, menus and floating panels. Off is fully solid."
            >
              <Segmented
                label="Glass"
                value={prefs.glass}
                onChange={(level) => setPreferences({ glass: level })}
                options={[
                  { value: 'off', label: 'Off' },
                  { value: 'subtle', label: 'Subtle' },
                  { value: 'pronounced', label: 'Pronounced' },
                ]}
              />
            </SettingRow>

            <SettingRow
              id="tilt-label"
              label="Tilted cards"
              description="A playful turn on some cards. They straighten when you reach for them."
            >
              <Switch
                aria-labelledby="tilt-label"
                checked={prefs.tilt}
                onCheckedChange={(tilt) => setPreferences({ tilt })}
              />
            </SettingRow>

            <SettingRow
              id="motion-label"
              label="Reduce motion"
              description="Turns the entrance animations and the intro off"
            >
              <Switch
                aria-labelledby="motion-label"
                checked={reduced}
                onCheckedChange={(on) => setPreferences({ motion: on ? 'reduced' : 'full' })}
              />
            </SettingRow>

            <SettingRow label="Intro" description="Play the opening animation again">
              <Button variant="outline" onClick={replayIntro} disabled={reduced}>
                <Sparkles aria-hidden /> Replay intro
              </Button>
            </SettingRow>
          </CardContent>
        </Card>

        <Card tilt="left" className="self-start">
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Your name greets you on the Today page</CardDescription>
          </CardHeader>
          <CardContent>
            <Well className="flex items-center gap-4 p-4">
              <UserAvatar
                name={me.user.fullName}
                src={me.user.avatarUrl}
                className="size-16 text-2xl"
              />
              <div className="min-w-0">
                <p className={cn(text.heading, 'truncate')}>{me.user.fullName}</p>
                <p className={cn(text.caption, 'truncate')}>
                  {primaryRoleLabel(me.roles)} · {me.institution.name}
                </p>
              </div>
            </Well>
            <DetailList
              className="mt-2"
              items={[
                { label: 'Username', value: me.user.username },
                { label: 'Email', value: me.user.email },
                { label: 'Institution code', value: me.institution.code },
                { label: 'Time zone', value: me.institution.timezone },
              ]}
            />
            <p className={cn(text.meta, 'mt-3')}>
              To change these, ask your department administrator.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
