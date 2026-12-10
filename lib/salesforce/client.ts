/**
 * Server-side Salesforce API client.
 *
 * Handles OAuth token exchange and authenticated REST API calls.
 * The client secret is only used here — never in client components or browser code.
 */

import { getSalesforceConfig } from "./config";
import {
  DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
  getTokens,
  saveTokens,
  type SalesforceTokens,
} from "./token-store";

export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  instance_url: string;
  issued_at: string;
  /** Omitted by Salesforce; present in some other OAuth providers. */
  expires_in?: number;
  token_type: string;
};

export type SalesforceQueryResult<T = Record<string, unknown>> = {
  totalSize: number;
  done: boolean;
  records: T[];
};

type SalesforceClientOptions = {
  accessToken: string;
  instanceUrl: string;
  /** Returns a fresh access token; called once when Salesforce answers 401. */
  onUnauthorized?: () => Promise<string>;
};

/**
 * Step 1 of OAuth: exchange the authorization code for access + refresh tokens.
 * Called from the callback route after the user approves access in Salesforce.
 */
export async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string
): Promise<SalesforceTokens> {
  const config = getSalesforceConfig();

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
  });

  const response = await fetch(
    `${config.loginUrl}/services/oauth2/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Salesforce token exchange failed (${response.status}): ${errorBody}`
    );
  }

  const data = (await response.json()) as TokenResponse;

  const tokens: SalesforceTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? "",
    instanceUrl: data.instance_url,
    issuedAt: Number(data.issued_at) || Date.now(),
    // Salesforce does not return expires_in — default to a typical session TTL.
    expiresIn:
      typeof data.expires_in === "number" && data.expires_in > 0
        ? data.expires_in
        : DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
    connectedAt: Date.now(),
  };

  await saveTokens(tokens);
  return tokens;
}

/**
 * Step 2: refresh an expired access token using the stored refresh token.
 * Called automatically by the client before expiry and on a 401.
 */
export async function refreshAccessToken(): Promise<SalesforceTokens> {
  const existing = await getTokens();
  if (!existing?.refreshToken) {
    throw new Error("No refresh token available. User must reconnect Salesforce.");
  }

  const config = getSalesforceConfig();

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: existing.refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });

  const response = await fetch(
    `${config.loginUrl}/services/oauth2/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Salesforce token refresh failed (${response.status}): ${errorBody}`
    );
  }

  const data = (await response.json()) as TokenResponse;

  const tokens: SalesforceTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? existing.refreshToken,
    instanceUrl: data.instance_url ?? existing.instanceUrl,
    issuedAt: Number(data.issued_at) || Date.now(),
    expiresIn:
      typeof data.expires_in === "number" && data.expires_in > 0
        ? data.expires_in
        : DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
    connectedAt: existing.connectedAt,
  };

  await saveTokens(tokens);
  return tokens;
}

/** Refresh a little before the access token actually expires. */
const REFRESH_SKEW_MS = 5 * 60 * 1000;

/**
 * Returns an authenticated client using the stored connection, or null if
 * Salesforce isn't connected. Refreshes the access token when it is near
 * expiry, and the client retries once on a 401.
 */
export async function getSalesforceClient(): Promise<SalesforceClient | null> {
  let tokens = await getTokens();
  if (!tokens) return null;

  const expiresAt = tokens.issuedAt + tokens.expiresIn * 1000;
  if (tokens.refreshToken && Date.now() > expiresAt - REFRESH_SKEW_MS) {
    try {
      tokens = await refreshAccessToken();
    } catch (error) {
      console.error("[salesforce/client] Proactive token refresh failed:", error);
    }
  }

  return createSalesforceClient(tokens, tokens.refreshToken ? refreshAccessTokenValue : undefined);
}

async function refreshAccessTokenValue(): Promise<string> {
  return (await refreshAccessToken()).accessToken;
}

/** Builds a client from tokens already in hand (e.g. right after OAuth exchange). */
export function createSalesforceClient(
  tokens: { accessToken: string; instanceUrl: string },
  onUnauthorized?: () => Promise<string>
): SalesforceClient {
  return new SalesforceClient({
    accessToken: tokens.accessToken,
    instanceUrl: tokens.instanceUrl,
    onUnauthorized,
  });
}

/**
 * Thin wrapper around the Salesforce REST API for SOQL queries.
 */
export class SalesforceClient {
  private accessToken: string;
  private instanceUrl: string;
  private onUnauthorized?: () => Promise<string>;

  constructor(options: SalesforceClientOptions) {
    this.onUnauthorized = options.onUnauthorized;
    this.accessToken = options.accessToken;
    this.instanceUrl = options.instanceUrl.replace(/\/$/, "");
  }

  /** Org instance URL returned by Salesforce OAuth (no trailing slash). */
  getInstanceUrl(): string {
    return this.instanceUrl;
  }

  /** fetch with bearer auth; on a 401 refresh the token once and retry. */
  private async authedFetch(url: string, signal?: AbortSignal): Promise<Response> {
    const send = () =>
      fetch(url, {
        headers: { Authorization: `Bearer ${this.accessToken}`, "Content-Type": "application/json" },
        signal,
        cache: "no-store",
      });
    let response = await send();
    if (response.status === 401 && this.onUnauthorized) {
      this.accessToken = await this.onUnauthorized();
      response = await send();
    }
    return response;
  }

  /**
   * Executes a SOQL query against the Salesforce REST API.
   * GET /services/data/v64.0/query?q={encoded SOQL}
   */
  async query<T = Record<string, unknown>>(
    soql: string
  ): Promise<SalesforceQueryResult<T>> {
    const url = new URL(`${this.instanceUrl}/services/data/v64.0/query`);
    url.searchParams.set("q", soql);

    const response = await this.authedFetch(url.toString());

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Salesforce query failed (${response.status}): ${errorBody}`
      );
    }

    return (await response.json()) as SalesforceQueryResult<T>;
  }

  /**
   * Fetches a Salesforce report via the Analytics REST API.
   * GET /services/data/v64.0/analytics/reports/{reportId}
   */
  async fetchReport<T = SalesforceReportResponse>(
    reportId: string,
    timeoutMs = 8000
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await this.authedFetch(
        `${this.instanceUrl}/services/data/v64.0/analytics/reports/${reportId}?includeDetails=true`,
        controller.signal
      );
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(
          "Report run timed out. Filter the saved report to a smaller set in Salesforce, then sync again."
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Salesforce report fetch failed (${response.status}): ${errorBody}`
      );
    }

    return (await response.json()) as T;
  }
}

export type SalesforceReportDataCell = {
  label: string;
  value?: unknown;
};

export type SalesforceReportGroupRef = {
  label?: string;
  value?: string | null;
};

export type SalesforceReportRow = {
  dataCells: SalesforceReportDataCell[];
  /** Deepest grouping label, kept for callers that only need one. */
  groupLabel?: string;
  /** Grouping levels from the outside in, including raw lookup labels. */
  groups?: SalesforceReportGroupRef[];
};

export type SalesforceGrouping = {
  key: string;
  label?: string;
  value?: string | null;
  groupings?: SalesforceGrouping[];
};

export type SalesforceReportResponse = {
  /** false when Salesforce truncated the report (sync API caps detail rows at 2,000). */
  allData?: boolean;
  attributes?: {
    reportName?: string;
    reportId?: string;
  };
  reportMetadata?: {
    reportFormat?: string;
    scope?: string;
    standardDateFilter?: { column?: string; durationValue?: string } | null;
    reportFilters?: Array<{ column?: string; operator?: string }>;
    detailColumns?: Array<string | { name?: string; label?: string }>;
    groupingsDown?: Array<string | { name?: string; label?: string }>;
  };
  reportExtendedMetadata?: {
    detailColumnInfo?: Record<string, { label?: string }>;
  };
  groupingsDown?: {
    groupings?: SalesforceGrouping[];
  };
  factMap?: Record<
    string,
    {
      rows?: SalesforceReportRow[];
    }
  >;
};

function indexGroupChains(
  nodes: SalesforceGrouping[] | undefined,
  ancestors: SalesforceReportGroupRef[] = [],
  map = new Map<string, SalesforceReportGroupRef[]>()
): Map<string, SalesforceReportGroupRef[]> {
  for (const group of nodes ?? []) {
    const chain = [
      ...ancestors,
      { label: group.label, value: group.value ?? null },
    ];
    if (group.key) map.set(group.key, chain);
    if (group.groupings?.length) indexGroupChains(group.groupings, chain, map);
  }
  return map;
}

function groupsForFactKey(
  factKey: string,
  groupings: Map<string, SalesforceReportGroupRef[]>
): SalesforceReportGroupRef[] {
  const downKey = factKey.split("!")[0] ?? "";
  if (groupings.has(downKey)) return groupings.get(downKey) ?? [];
  const parent = downKey.split("_")[0] ?? "";
  return groupings.get(parent) ?? [];
}

/**
 * Detail rows for a report run.
 * Summary reports keep row data on each group key. The grand total key `T!T`
 * is often present with an empty row list, so it cannot be preferred blindly.
 */
export function collectReportDetailRows(
  response: SalesforceReportResponse
): SalesforceReportRow[] {
  const factMap = response.factMap ?? {};
  const groupings = indexGroupChains(response.groupingsDown?.groupings);
  const groupedRows = Object.entries(factMap)
    .filter(([key]) => key !== "T!T")
    .flatMap(([key, section]) => {
      const groups = groupsForFactKey(key, groupings);
      const groupLabel = (groups.at(-1)?.label ?? "").trim();
      return (section.rows ?? []).map((row) => ({
        ...row,
        groupLabel: groupLabel && groupLabel !== "-" ? groupLabel : undefined,
        groups,
      }));
    });

  if (groupedRows.length > 0) return groupedRows;
  return factMap["T!T"]?.rows ?? [];
}
