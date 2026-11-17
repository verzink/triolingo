import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { settingsQuery } from "../api/queries";
import { AboutYouSection } from "../settings/AboutYouSection";
import { AppSection } from "../settings/AppSection";
import { FeedbackSection } from "../settings/FeedbackSection";
import { ModelSection } from "../settings/ModelSection";
import { PartnerSection } from "../settings/PartnerSection";
import { PracticeSection } from "../settings/PracticeSection";
import { PromoCard } from "../settings/PromoCard";
import { useSaveSettings } from "../settings/save-settings";
import { SectionNav } from "../settings/SectionNav";
import { PageHeading } from "../ui/PageHeading";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const { data: settings, isError } = useQuery(settingsQuery);
  const { save, failed } = useSaveSettings();

  return (
    <>
      <title>Settings · Triolingo</title>
      <PageHeading title="Settings" subline="Changes save as you go." />
      {settings !== undefined ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)_17.5rem]">
          <SectionNav />
          <div className="space-y-6">
            <ModelSection settings={settings} save={save} />
            <AboutYouSection settings={settings} save={save} />
            <PracticeSection settings={settings} save={save} />
            <PartnerSection settings={settings} save={save} />
            <FeedbackSection settings={settings} save={save} />
            <AppSection settings={settings} save={save} />
          </div>
          <PromoCard />
        </div>
      ) : isError ? (
        <p role="alert" className="mt-8">
          Couldn't load your settings. Check that the server is running.
        </p>
      ) : (
        <p className="mt-8 text-muted">Loading your settings</p>
      )}
      {failed && (
        <p
          role="alert"
          className="sticky bottom-6 mx-auto mt-8 w-fit rounded-2xl border border-white/12 bg-raised px-4 py-2.5 text-sm shadow-glass"
        >
          Couldn't save your last change. Check that the server is running and try again.
        </p>
      )}
    </>
  );
}
