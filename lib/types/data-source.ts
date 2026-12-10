/** Where dashboard lead/pipeline rows are currently coming from. */
export type DataSourceKind = "salesforce" | "csv" | "mock";

export type DataSource = {
  kind: DataSourceKind;
  /** Short label for UI badges. */
  label: string;
  /** Extra detail (report name, filename, or fallback reason). */
  detail: string;
  /** Why fallback was used, when not live Salesforce. */
  /** ISO time of the last admin sync (Salesforce source only). */
  syncedAt?: string;
  /** True when the synced report was cut short by Salesforce's row cap. */
  partial?: boolean;
  reason?:
    | "not_connected"
    | "not_synced"
    | "empty_report"
    | "fetch_error"
    | "report_not_configured";
};
