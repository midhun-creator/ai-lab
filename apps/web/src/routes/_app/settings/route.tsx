import { createFileRoute, Outlet } from '@tanstack/react-router';
import { SETTINGS_TABS } from '@/components/settings';
import { PageHeader } from '@/components/shell/page-header';
import { SectionPanel, SectionTabs } from '@/components/ui/section-tabs';
import { layout } from '@/design/system';

/** Settings: one page whose sections are tabs, so switching glides instead of reloading. */
export const Route = createFileRoute('/_app/settings')({
  component: SettingsLayout,
});

function SettingsLayout() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile, the look of AI LAB and your devices" />
      <div className={layout.stack}>
        <div className="stagger">
          <SectionTabs tabs={SETTINGS_TABS} label="Settings sections" />
        </div>
        <SectionPanel>
          <Outlet />
        </SectionPanel>
      </div>
    </>
  );
}
