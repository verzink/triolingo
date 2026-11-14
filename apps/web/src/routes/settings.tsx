import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { settingsQuery } from "../api/queries";
import { AboutYouSection } from "../settings/AboutYouSection";
import { AppSection } from "../settings/AppSection";
import { FeedbackSection } from "../settings/FeedbackSection";
import { PartnerSection } from "../settings/PartnerSection";
import { PracticeSection } from "../settings/PracticeSection";
import { useSaveSettings } from "../settings/save-settings";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const { data: settings, isError } = useQuery(settingsQuery);
  const { save, failed } = useSaveSettings();

  return (
    <>
      <title>Settings · triolingo</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight">
        Settings
      </h1>
      <p className="mt-2 text-muted">Changes are saved as you make them.</p>
      {settings !== undefined ? (
        <>
          <AboutYouSection settings={settings} save={save} />
          <PracticeSection settings={settings} save={save} />
          <PartnerSection settings={settings} save={save} />
          <FeedbackSection settings={settings} save={save} />
          <AppSection settings={settings} save={save} />
        </>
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
          className="sticky bottom-6 mx-auto mt-8 w-fit rounded-md border border-line bg-surface px-4 py-2 shadow-sm"
        >
          Couldn't save your last change. Check that the server is running and try again.
        </p>
      )}
    </>
  );
}
