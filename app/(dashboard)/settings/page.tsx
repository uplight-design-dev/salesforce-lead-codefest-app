import { hasActiveConnection } from "@/lib/salesforce/token-store";
import { isGoogleAnalyticsConfigured } from "@/lib/google-analytics/config";
import { getReportConfig } from "@/lib/salesforce/reports";
import { getSalesforceLoginUrl, getSalesforceRedirectUri } from "@/lib/salesforce/config";
import { hasAdminSession } from "@/lib/admin/session";
import { getCsvSourceMeta } from "@/lib/data/csv-leads";
import { BuildStamp } from "@/components/settings/build-stamp";
import { SettingsIntegrations } from "@/components/settings/settings-integrations";
import { Header } from "@/components/layout/header";
import { PageContent } from "@/components/layout/page-content";

type SettingsPageProps = {
  searchParams: Promise<{
    connected?: string;
    error?: string;
    warning?: string;
  }>;
};

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams;
  const oauthSucceeded = params.connected === "true";
  const salesforceConnected = oauthSucceeded || (await hasActiveConnection());

  return (
    <>
      <Header
        title="Settings"
        description="Connect data sources — Salesforce reports, Google Analytics, and Lead Tracker CSV uploads."
      />

      <PageContent>
        <div className="mx-auto mb-6 max-w-2xl">
          <BuildStamp />
        </div>
        <SettingsIntegrations
          salesforceConnected={salesforceConnected}
          googleAnalyticsConfigured={isGoogleAnalyticsConfigured()}
          salesforceReportsConfigured={Boolean(getReportConfig())}
          salesforceReportId={getReportConfig()?.engagedContactsReportId}
          salesforceRedirectUri={getSalesforceRedirectUri()}
          salesforceLoginUrl={getSalesforceLoginUrl()}
          connected={oauthSucceeded}
          error={params.error ? decodeURIComponent(params.error) : undefined}
          warning={params.warning}
          csvMeta={getCsvSourceMeta()}
          csvAdminAuthenticated={await hasAdminSession()}
        />
      </PageContent>
    </>
  );
}
