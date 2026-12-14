/**
 * Salesforce Reports API integration.
 *
 * Pulls engaged contacts from the [SDR] 2026-Engaged Contacts report
 * (and optional pipeline/team reports) via the Analytics REST API.
 */

import {
  collectReportDetailRows,
  getSalesforceClient,
  type SalesforceClient,
  type SalesforceReportResponse,
} from "./client";
import { getSnapshot } from "./snapshot";
import {
  buildLeadsFromEngagementRows,
  type EngagementRow,
} from "@/lib/data/csv-leads";
import { applyStatusOverrides } from "@/lib/data/lead-status-overrides";
import { getCsvLeads, getCsvSourceMeta } from "@/lib/data/csv-leads";
import { getCsvPipelineMetrics } from "@/lib/data/csv-metrics";
import { mockLeads } from "@/lib/data/mock-leads";
import { mockPipeline } from "@/lib/data/mock-pipeline";
import { sortLeadsForDisplay } from "@/lib/leads/sort-leads";
import type { DataSource } from "@/lib/types/data-source";
import type { Lead, PipelineMetrics } from "@/lib/types/lead";

export type { DataSource, DataSourceKind } from "@/lib/types/data-source";

/** Salesforce report: [SDR] 2026-Engaged Contacts */
export const ENGAGED_CONTACTS_REPORT_NAME = "[SDR] 2026-Engaged Contacts";

function getCsvFallbackLabel(): string {
  return getCsvSourceMeta().filename;
}

export type LeadsResult = {
  leads: Lead[];
  source: DataSource;
};

export type PipelineResult = {
  pipeline: PipelineMetrics;
  source: DataSource;
};

function salesforceSource(reportName: string, reportId: string): DataSource {
  return {
    kind: "salesforce",
    label: "Salesforce",
    detail: `${reportName} (${reportId})`,
  };
}

function csvSource(
  reason: NonNullable<DataSource["reason"]>
): DataSource {
  return {
    kind: "csv",
    label: "Backup CSV",
    detail: getCsvFallbackLabel(),
    reason,
  };
}

function mockSource(
  reason: NonNullable<DataSource["reason"]>
): DataSource {
  return {
    kind: "mock",
    label: "Demo mock data",
    detail: "Built-in sample leads",
    reason,
  };
}

async function withOverrides(result: LeadsResult): Promise<LeadsResult> {
  return {
    ...result,
    leads: sortLeadsForDisplay(await applyStatusOverrides(result.leads)),
  };
}

async function getFallbackLeadsResult(
  reason: NonNullable<DataSource["reason"]>
): Promise<LeadsResult> {
  const csvLeads = getCsvLeads();
  if (csvLeads.length > 0) {
    return await withOverrides({ leads: csvLeads, source: csvSource(reason) });
  }

  console.log(
    "[salesforce/reports] Using mock leads — CSV not found and Salesforce is not connected."
  );
  return await withOverrides({ leads: mockLeads, source: mockSource(reason) });
}

export type SalesforceReportConfig = {
  engagedContactsReportId: string;
  pipelineReportId: string;
  teamPerformanceReportId: string;
};

export function getEngagedContactsReportId(): string | null {
  return (
    process.env.SALESFORCE_ENGAGED_CONTACTS_REPORT_ID ??
    process.env.SALESFORCE_LEADS_REPORT_ID ??
    null
  );
}

export function getReportConfig(): SalesforceReportConfig | null {
  const engagedContactsReportId = getEngagedContactsReportId();
  const pipelineReportId = process.env.SALESFORCE_PIPELINE_REPORT_ID;
  const teamPerformanceReportId = process.env.SALESFORCE_TEAM_REPORT_ID;

  if (!engagedContactsReportId && !pipelineReportId) return null;

  return {
    engagedContactsReportId: engagedContactsReportId ?? "",
    pipelineReportId: pipelineReportId ?? "",
    teamPerformanceReportId: teamPerformanceReportId ?? "",
  };
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

type ReportCell = { label?: string; value?: unknown };

const SALESFORCE_ID = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/;
/** Hyperlink formulas show up as `ENCODED_/<id>` when the display name was stripped. */
const ENCODED_TOKEN = /^ENCODED_\/[a-zA-Z0-9]{15,18}$/i;

function cellText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function isSalesforceId(value: string): boolean {
  return SALESFORCE_ID.test(value);
}

function isEncodedToken(value: string): boolean {
  return ENCODED_TOKEN.test(value.trim()) || value.includes("_HL_ENCODED_") || value.includes("ENCODED_/");
}

/**
 * Salesforce hyperlink formulas come back as
 * `_HL_ENCODED_/<id>_HL_<Name>_HL__blank_HL_` or the shortened label `ENCODED_/<id>`.
 */
function decodeHlEncoded(value: string): string {
  if (!value.includes("_HL_")) return "";

  const parts = value
    .split("_HL_")
    .map((part) => part.replace(/^\/+/, "").trim())
    .filter((part) => {
      if (!part) return false;
      const lower = part.toLowerCase();
      return lower !== "encoded" && lower !== "blank" && lower !== "_blank" && lower !== "self" && lower !== "_self";
    });

  const name = parts.find((part) => !isSalesforceId(part) && !isEncodedToken(part));
  return name ?? "";
}

function anchorText(value: string): string {
  const match = value.match(/<a\b[^>]*>([^<]+)<\/a>/i);
  const text = match?.[1]?.trim() ?? "";
  return text && !isEncodedToken(text) && !isSalesforceId(text) ? text : "";
}

function cellValue(cell: ReportCell | undefined): string {
  if (!cell) return "";
  const label = (cell.label ?? "").trim();
  const value = cellText(cell.value);

  const decoded =
    decodeHlEncoded(value) ||
    decodeHlEncoded(label) ||
    anchorText(value) ||
    anchorText(label);
  if (decoded) return decoded;

  if (isEncodedToken(label) || isEncodedToken(value)) return "";

  if (isSalesforceId(value) && label && label !== "-" && !isSalesforceId(label)) {
    return label;
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  if (label && label !== "-") return label;
  return value;
}

function recordIdFromText(text: string): string {
  const match = text.match(/(003[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?|00Q[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)/);
  return match?.[1] ?? "";
}

function contactIdFromCells(cells: ReportCell[]): string {
  for (const cell of cells) {
    const fromValue = recordIdFromText(cellText(cell.value));
    if (fromValue) return fromValue;
    const fromLabel = recordIdFromText(cell.label ?? "");
    if (fromLabel) return fromLabel;
  }
  return "";
}

function isDisplayablePerson(value: string): boolean {
  if (!value || value.startsWith("Contact ")) return false;
  if (isEncodedToken(value) || isSalesforceId(value) || value.includes("@")) return false;
  return true;
}

type ReportColumn = {
  keys: string[];
};

function reportColumns(response: SalesforceReportResponse): ReportColumn[] {
  const detailColumns = response.reportMetadata?.detailColumns ?? [];
  const info = response.reportExtendedMetadata?.detailColumnInfo ?? {};

  return detailColumns.map((column) => {
    const apiName = typeof column === "string" ? column : column.name ?? "";
    const label =
      (typeof column === "object" ? column.label : undefined) ?? info[apiName]?.label ?? "";
    return {
      keys: [normalizeKey(apiName), normalizeKey(label)].filter(Boolean),
    };
  });
}

function columnMatches(column: ReportColumn, pattern: string, exact: boolean): boolean {
  return column.keys.some((key) => (exact ? key === pattern : key.includes(pattern)));
}

function columnExcluded(column: ReportColumn, excluded: string[]): boolean {
  return excluded.some((pattern) => column.keys.some((key) => key.includes(pattern)));
}

function findColumnIndex(
  columns: ReportColumn[],
  patterns: string[],
  excluded: string[] = []
): number {
  for (const pattern of patterns) {
    const exact = columns.findIndex(
      (column) => !columnExcluded(column, excluded) && columnMatches(column, pattern, true)
    );
    if (exact >= 0) return exact;
  }

  for (const pattern of patterns) {
    const partial = columns.findIndex(
      (column) => !columnExcluded(column, excluded) && columnMatches(column, pattern, false)
    );
    if (partial >= 0) return partial;
  }

  return -1;
}

function personName(mapped: string): string {
  return isDisplayablePerson(mapped) ? mapped : "";
}

/** Segment buckets from the lead tracker, e.g. `6_Prospect` or `2_Gold`. */
function isSegmentCode(value: string): boolean {
  return /^\d+_[a-z]/i.test(value.trim());
}

const COLOR_WORDS = new Set(["yellow", "green", "red", "blue", "orange", "gray", "grey"]);
const MEMBER_STATUSES = [
  "clicked email",
  "opened email",
  "no engagement",
  "converted",
  "sent",
  "responded",
  "registered",
];

function memberStatusFromCells(cells: ReportCell[]): string {
  for (const cell of cells) {
    const label = (cell.label ?? "").trim();
    if (MEMBER_STATUSES.includes(label.toLowerCase())) return label;
  }
  return "";
}

function isUsableCompany(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "-" || trimmed.includes("<") || trimmed.includes(">")) return false;
  if (COLOR_WORDS.has(trimmed.toLowerCase()) || isSegmentCode(trimmed)) return false;
  if (isEncodedToken(trimmed) || isSalesforceId(trimmed)) return false;
  if (MEMBER_STATUSES.includes(trimmed.toLowerCase())) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) return false;
  return true;
}

type GroupRole = "account" | "campaign" | "other";

function groupColumnKeys(response: SalesforceReportResponse): string[] {
  return (response.reportMetadata?.groupingsDown ?? []).map((column) => {
    const apiName = typeof column === "string" ? column : column.name ?? "";
    const label = typeof column === "object" ? column.label ?? "" : "";
    return [normalizeKey(apiName), normalizeKey(label)].filter(Boolean).join(" ");
  });
}

function groupId(group: { label?: string; value?: string | null }): string {
  const label = group.label ?? "";
  const href = label.match(/\/([a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?)/)?.[1] ?? "";
  const value = cellText(group.value);
  if (isSalesforceId(value)) return value;
  return isSalesforceId(href) ? href : "";
}

function groupText(group: { label?: string; value?: string | null }): string {
  const label = (group.label ?? "").trim();
  const value = cellText(group.value);
  return (
    anchorText(label) ||
    decodeHlEncoded(label) ||
    anchorText(value) ||
    decodeHlEncoded(value) ||
    (isEncodedToken(label) || label.includes("<") ? "" : label === "-" ? "" : label)
  );
}

function groupRole(columnKey: string, id: string): GroupRole {
  if (id.startsWith("001")) return "account";
  if (id.startsWith("701")) return "campaign";
  if (columnKey.includes("account") && !columnKey.includes("campaign")) return "account";
  if (columnKey.includes("campaign")) return "campaign";
  return "other";
}

function parseReportTouches(response: SalesforceReportResponse): EngagementRow[] {
  const columns = reportColumns(response);
  const rows = collectReportDetailRows(response);

  if (!columns.length || !rows.length) {
    return [];
  }

  const nameIndex = findColumnIndex(
    columns,
    ["fullname", "contactname", "membername", "name"],
    ["account", "campaign", "email", "owner", "status", "date", "title", "company", "first", "last"]
  );
  const firstNameIndex = findColumnIndex(columns, ["firstname"], ["account", "campaign"]);
  const lastNameIndex = findColumnIndex(columns, ["lastname"], ["account", "campaign"]);
  const emailIndex = findColumnIndex(columns, ["email"]);
  const companyIndex = findColumnIndex(
    columns,
    ["accountname", "account", "company"],
    ["date", "status", "owner", "source", "email", "color", "tier", "rating", "score", "parent", "health", "campaign", "segment"]
  );
  const campaignIndex = findColumnIndex(
    columns,
    ["campaignname", "campaign"],
    ["member", "status", "date", "owner", "email"]
  );
  const titleIndex = findColumnIndex(columns, ["title"], ["account", "campaign"]);
  const ownerIndex = findColumnIndex(columns, ["owner"], ["campaign"]);
  const segmentIndex = findColumnIndex(
    columns,
    ["segment"],
    ["campaign", "status", "email"]
  );
  const healthIndex = findColumnIndex(
    columns,
    ["accounthealth", "health"],
    ["date", "status", "owner"]
  );
  const leadStatusIndex = findColumnIndex(
    columns,
    ["leadstatus"],
    ["member", "campaign", "date"]
  );
  const statusIndex = findColumnIndex(
    columns,
    ["memberstatus", "campaignmemberstatus"],
    ["date", "modified", "account", "lead"]
  );
  const lastActivityIndex = findColumnIndex(columns, [
    "statuslastmodifieddate",
    "lastmodifieddate",
    "lastactivitydate",
    "lastmodified",
  ]);
  const groupingKeys = groupColumnKeys(response);

  return rows.map((row) => {
    const cells = row.dataCells;

    const getCell = (index: number): string =>
      index >= 0 && index < cells.length ? cellValue(cells[index]) : "";

    const firstName = getCell(firstNameIndex);
    const lastName = getCell(lastNameIndex);
    const combinedName = [firstName, lastName].filter(isDisplayablePerson).join(" ").trim();
    const name = personName(getCell(nameIndex)) || combinedName;
    const salesforceId = contactIdFromCells(cells);
    const lastActivityRaw = getCell(lastActivityIndex);
    const memberStatus = getCell(statusIndex) || memberStatusFromCells(cells);
    const title = getCell(titleIndex);
    const segment = getCell(segmentIndex) || segmentFromCells(cells);
    const accountHealth = getCell(healthIndex);

    let accountFromGroup = "";
    let campaignFromGroup = "";
    (row.groups ?? []).forEach((group, level) => {
      const text = groupText(group);
      const role = groupRole(groupingKeys[level] ?? "", groupId(group));
      if (!text) return;
      if (role === "account") accountFromGroup = text;
      else if (role === "campaign") campaignFromGroup = text;
    });

    const columnCompany = getCell(companyIndex);
    const columnCampaign = getCell(campaignIndex);
    // The report is grouped by Campaign Name; that grouping is the real name. A loose
    // "campaign" detail column (e.g. a solution/category field) must not override it.
    const campaign = campaignFromGroup || columnCampaign;
    const company =
      isUsableCompany(columnCompany) && columnCompany !== campaign
        ? columnCompany
        : isUsableCompany(accountFromGroup)
          ? accountFromGroup
          : isUsableCompany(columnCompany)
            ? columnCompany
            : "";

    return {
      Owner: getCell(ownerIndex),
      "Full Name": name,
      Title: title,
      Company: company,
      Email: getCell(emailIndex),
      "Campaign Name": campaign,
      "Member Status": memberStatus,
      "Lead Status": getCell(leadStatusIndex),
      "Last Activity Date": lastActivityRaw,
      Segment: isSegmentCode(segment) ? segment : "",
      "Account Health": accountHealth,
      salesforceId,
    };
  });
}

function segmentFromCells(cells: ReportCell[]): string {
  for (const cell of cells) {
    const text = cellValue(cell);
    if (isSegmentCode(text)) return text;
  }
  return "";
}

function idKey(id: string): string {
  return id.slice(0, 15);
}

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

function quoteIds(ids: string[]): string {
  return ids
    .filter((id) => isSalesforceId(id))
    .map((id) => `'${id}'`)
    .join(",");
}

type ResolvedRecord = {
  name: string;
  title: string;
  email: string;
  company: string;
};

/** One shared company across many email domains is a campaign or grouping column, not the account. */
function companyIsSharedLabel(rows: Array<{ company: string; email: string }>): boolean {
  const companies = new Set(rows.map((row) => row.company.trim()).filter(Boolean));
  const domains = new Set(
    rows
      .map((row) => row.email.split("@")[1]?.trim().toLowerCase() ?? "")
      .filter(Boolean)
  );
  return companies.size === 1 && domains.size > 1;
}

async function queryRecords(
  client: SalesforceClient,
  soql: string
): Promise<Array<Record<string, unknown>>> {
  const result = await client.query<Record<string, unknown>>(soql);
  return result.records ?? [];
}

/**
 * Name columns on this report are hyperlink formulas. The Analytics API returns
 * `ENCODED_/<contact id>` instead of the name shown in Salesforce. Look the
 * contact or lead up so the table can show the real name and account.
 */
async function hydrateTouches(
  client: SalesforceClient,
  touches: EngagementRow[]
): Promise<EngagementRow[]> {
  const replaceSharedCompany = companyIsSharedLabel(
    touches.map((touch) => ({ company: touch.Company, email: touch.Email }))
  );
  const needsLookup = (touch: EngagementRow) =>
    !isDisplayablePerson(touch["Full Name"]) || !touch.Company || replaceSharedCompany;
  const contactIds = [
    ...new Set(
      touches
        .filter(needsLookup)
        .map((touch) => touch.salesforceId ?? "")
        .filter((id) => id.startsWith("003") && isSalesforceId(id))
    ),
  ];
  const leadIds = [
    ...new Set(
      touches
        .filter(needsLookup)
        .map((touch) => touch.salesforceId ?? "")
        .filter((id) => id.startsWith("00Q") && isSalesforceId(id))
    ),
  ];
  if (contactIds.length === 0 && leadIds.length === 0) return touches;

  const resolved = new Map<string, ResolvedRecord>();

  try {
    for (const batch of chunk(contactIds, 100)) {
      const inClause = quoteIds(batch);
      let records: Array<Record<string, unknown>> = [];
      try {
        records = await queryRecords(
          client,
          `SELECT Id, Name, Title, Email, Account.Name FROM Contact WHERE Id IN (${inClause})`
        );
      } catch (error) {
        console.warn("[salesforce/reports] Contact account lookup failed, retrying names only:", error);
        records = await queryRecords(
          client,
          `SELECT Id, Name, Title, Email FROM Contact WHERE Id IN (${inClause})`
        );
      }

      for (const record of records) {
        const id = typeof record.Id === "string" ? record.Id : "";
        if (!id) continue;
        const account = record.Account as { Name?: string } | null | undefined;
        resolved.set(idKey(id), {
          name: typeof record.Name === "string" ? record.Name : "",
          title: typeof record.Title === "string" ? record.Title : "",
          email: typeof record.Email === "string" ? record.Email : "",
          company: typeof account?.Name === "string" ? account.Name : "",
        });
      }
    }

    for (const batch of chunk(leadIds, 100)) {
      const records = await queryRecords(
        client,
        `SELECT Id, Name, Title, Email, Company FROM Lead WHERE Id IN (${quoteIds(batch)})`
      );
      for (const record of records) {
        const id = typeof record.Id === "string" ? record.Id : "";
        if (!id) continue;
        resolved.set(idKey(id), {
          name: typeof record.Name === "string" ? record.Name : "",
          title: typeof record.Title === "string" ? record.Title : "",
          email: typeof record.Email === "string" ? record.Email : "",
          company: typeof record.Company === "string" ? record.Company : "",
        });
      }
    }
  } catch (error) {
    console.warn("[salesforce/reports] Could not resolve encoded report names:", error);
    return touches;
  }

  return touches.map((touch) => {
    const record = resolved.get(idKey(touch.salesforceId ?? ""));
    if (!record) return touch;

    const nameMissing = !isDisplayablePerson(touch["Full Name"]);
    const companyMissing = !touch.Company || isEncodedToken(touch.Company) || replaceSharedCompany;
    return {
      ...touch,
      "Full Name": nameMissing && record.name ? record.name : touch["Full Name"],
      Title: touch.Title || record.title,
      Email: touch.Email || record.email,
      Company: companyMissing && record.company ? record.company : touch.Company,
    };
  });
}

/**
 * Runs the engaged-contacts report against Salesforce. ONLY called by the admin
 * sync (never during a page view). Returns null when Salesforce isn't connected.
 */
export async function fetchEngagedContactsFromSalesforce(): Promise<{
  leads: Lead[];
  reportName: string;
  reportId: string;
  touchCount: number;
  reportComplete: boolean;
} | null> {
  const reportId = getEngagedContactsReportId();
  const client = await getSalesforceClient();
  if (!client || !reportId) return null;

  // Sync runs in its own request (maxDuration 300s), so allow the report time to finish.
  const response = await client.fetchReport(reportId, 150_000);
  const rawRows = collectReportDetailRows(response).length;
  if (rawRows === 0) {
    // Tell the admin *why* it may be empty, using what Salesforce says about the report.
    const meta = response.reportMetadata;
    const facts = [
      `format ${meta?.reportFormat ?? "unknown"}`,
      `scope "${meta?.scope ?? "unknown"}"`,
      `${meta?.reportFilters?.length ?? 0} filter(s)`,
      meta?.standardDateFilter?.durationValue
        ? `date filter "${meta.standardDateFilter.durationValue}" on ${meta.standardDateFilter.column ?? "a date field"}`
        : "no date filter",
      `${response.reportMetadata?.detailColumns?.length ?? 0} columns`,
      `allData=${String(response.allData)}`,
    ].join(", ");
    throw new Error(
      `Salesforce returned 0 detail rows for report ${reportId} (${facts}). ` +
        "Open the report in Salesforce while signed in as the connected user: if it shows rows there, " +
        "its scope or filters (e.g. 'My campaigns', a date range) are hiding them from this connection."
    );
  }
  const result = await finishEngagedContactsReport(response, reportId, client);
  return {
    ...result,
    // Salesforce sets allData=false when it cut the result at the API row cap.
    reportComplete: response.allData !== false,
  };
}

async function finishEngagedContactsReport(
  response: SalesforceReportResponse,
  reportId: string,
  client: SalesforceClient
): Promise<{
  leads: Lead[];
  reportName: string;
  reportId: string;
  touchCount: number;
}> {
  const reportName =
    response.attributes?.reportName ?? ENGAGED_CONTACTS_REPORT_NAME;
  const touches = await hydrateTouches(client, parseReportTouches(response));

  return {
    leads: buildLeadsFromEngagementRows(touches),
    reportName,
    reportId,
    touchCount: touches.length,
  };
}

/**
 * Returns leads plus where they came from (Salesforce report, CSV, or mock).
 * Prefer this when the UI needs a data-source indicator.
 */
export async function getLeadsResult(): Promise<LeadsResult> {
  try {
    const snapshot = await getSnapshot();
    if (snapshot && snapshot.leads.length > 0) {
      return await withOverrides({
        leads: snapshot.leads,
        source: {
          kind: "salesforce",
          label: "Salesforce",
          detail: `${snapshot.reportName} (${snapshot.reportId})`,
          syncedAt: snapshot.syncedAt,
          partial: snapshot.reportComplete === false,
        },
      });
    }
    console.log("[salesforce/reports] No synced snapshot yet — using SDR Lead Tracker CSV.");
    return await getFallbackLeadsResult("not_synced");
  } catch (error) {
    console.error("[salesforce/reports] Could not read synced snapshot:", error);
    return await getFallbackLeadsResult("fetch_error");
  }
}

/**
 * Returns leads from the last admin sync of [SDR] 2026-Engaged Contacts.
 * Falls back to the SDR Lead Tracker CSV, then mock data, until the first sync.
 */
export async function getLeads(): Promise<Lead[]> {
  const { leads } = await getLeadsResult();
  return leads;
}

export async function getLeadById(id: string): Promise<Lead | undefined> {
  const leads = await getLeads();
  return leads.find((lead) => lead.id === id);
}

/**
 * Fetches pipeline metrics plus data-source metadata.
 */
export async function fetchPipelineResult(): Promise<PipelineResult> {
  const reportConfig = getReportConfig();
  const client = await getSalesforceClient().catch(() => null);

  if (!client || !reportConfig?.pipelineReportId) {
    const csvPipeline = getCsvPipelineMetrics();
    if (getCsvLeads().length > 0) {
      console.log("[salesforce/reports] Using pipeline metrics from SDR Lead Tracker CSV.");
      return {
        pipeline: csvPipeline,
        source: csvSource(
          client ? "report_not_configured" : "not_connected"
        ),
      };
    }

    console.log(
      "[salesforce/reports] Using mock pipeline — connect Salesforce and set SALESFORCE_PIPELINE_REPORT_ID."
    );
    return {
      pipeline: mockPipeline,
      source: mockSource(
        client ? "report_not_configured" : "not_connected"
      ),
    };
  }

  // TODO: Parse pipeline report factMap into PipelineMetrics
  console.log(
    `[salesforce/reports] Would fetch pipeline report ${reportConfig.pipelineReportId} — returning mock data.`
  );
  return {
    pipeline: mockPipeline,
    source: mockSource("report_not_configured"),
  };
}

/**
 * Fetches pipeline metrics from a Salesforce report.
 */
export async function fetchPipelineFromReport(): Promise<PipelineMetrics> {
  const { pipeline } = await fetchPipelineResult();
  return pipeline;
}
