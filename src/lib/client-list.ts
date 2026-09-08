/**
 * Builds Premier's client list from Current RMS opportunities.
 *
 * The shape of an opportunity varies between accounts, so which field holds
 * the client and which holds the job value are inputs, not assumptions — the
 * preview endpoint discovers the candidates and the caller picks. Anything
 * that could quietly skew the numbers (a filter the API ignored, a value
 * field that isn't there) is counted and returned in `diagnostics` rather
 * than being absorbed into a plausible-looking total.
 */

import {
  asNumber,
  asString,
  fetchAllPages,
  loadMembers,
  memberName,
  memberType,
  type Json,
  type QueryParams,
} from "./current-rms";

export const EMBEDDED_MEMBER = "member";

export interface ClientListQuery {
  from: string | null;
  to: string | null;
  statuses: number[];
  clientField: string;
  valueField: string | null;
}

export interface ClientJob {
  number: string | null;
  name: string;
  date: string | null;
  value: number | null;
}

export interface ClientRow {
  id: string;
  name: string;
  type: string;
  jobCount: number;
  firstJob: string | null;
  lastJob: string | null;
  totalValue: number | null;
  jobs: ClientJob[];
}

export interface UnresolvedRow {
  number: string | null;
  name: string;
  date: string | null;
  rawValue: string | null;
}

export interface ClientListResult {
  clients: ClientRow[];
  unresolved: UnresolvedRow[];
  diagnostics: {
    opportunitiesFetched: number;
    pagesFetched: number;
    reportedTotal: number | null;
    truncated: boolean;
    statusFilterHonoured: boolean | null;
    droppedByStatus: number;
    droppedByDate: number;
    valueFieldPresent: number;
    valueFieldMissing: number;
    warnings: string[];
  };
}

export function parseClientListQuery(sp: URLSearchParams): ClientListQuery {
  const statuses = (sp.get("statuses") ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n));

  return {
    from: sp.get("from") || null,
    to: sp.get("to") || null,
    statuses,
    clientField: sp.get("clientField") || EMBEDDED_MEMBER,
    valueField: sp.get("valueField") || null,
  };
}

export function opportunityParams(q: ClientListQuery): QueryParams {
  const params: QueryParams = {
    filtermode: "all",
    "q[s][]": "starts_at asc",
  };
  if (q.statuses.length) params["q[status_eq_any][]"] = q.statuses;
  if (q.from) params["q[starts_at_gteq]"] = `${q.from}T00:00:00.000Z`;
  if (q.to) params["q[starts_at_lteq]"] = `${q.to}T23:59:59.999Z`;
  return params;
}

export function jobLabel(opp: Json): string {
  const subject = asString(opp.subject) ?? asString(opp.name);
  if (subject) return subject;
  const number = asString(opp.number);
  return number ? `Opportunity #${number}` : "Untitled opportunity";
}

export async function buildClientList(q: ClientListQuery): Promise<ClientListResult> {
  const warnings: string[] = [];

  const { items, pages, truncated, reportedTotal } = await fetchAllPages(
    "/opportunities",
    opportunityParams(q),
    "opportunities"
  );

  if (truncated) {
    warnings.push(
      "Hit the page-count safety limit — these results are incomplete. Narrow the date range and pull again."
    );
  }
  if (reportedTotal !== null && reportedTotal !== items.length && !truncated) {
    warnings.push(
      `Current RMS reported ${reportedTotal} matching opportunities but ${items.length} were returned.`
    );
  }

  // The API silently ignores filter parameters it doesn't recognise, so
  // re-check every record locally instead of trusting that the server
  // narrowed the set.
  let droppedByStatus = 0;
  let droppedByDate = 0;

  const kept = items.filter((opp) => {
    if (q.statuses.length) {
      const status = asNumber(opp.status);
      if (status === null || !q.statuses.includes(status)) {
        droppedByStatus++;
        return false;
      }
    }
    const startsAt = asString(opp.starts_at);
    if (startsAt) {
      const day = startsAt.slice(0, 10);
      if ((q.from && day < q.from) || (q.to && day > q.to)) {
        droppedByDate++;
        return false;
      }
    }
    return true;
  });

  // If the server had honoured the status filter nothing would have been
  // dropped here, so a non-zero count means the filter was ignored.
  const statusFilterHonoured = q.statuses.length ? droppedByStatus === 0 : null;

  if (statusFilterHonoured === false) {
    warnings.push(
      `Current RMS returned ${droppedByStatus} opportunities outside the selected statuses — the status filter was ignored, so they were filtered out here instead.`
    );
  }
  if (droppedByDate > 0) {
    warnings.push(
      `Current RMS returned ${droppedByDate} opportunities outside the date range; they were filtered out here.`
    );
  }

  // Only pull the (potentially large) Members table when the chosen field is
  // an id that has to be joined. The embedded member object needs no join.
  const useEmbedded = q.clientField === EMBEDDED_MEMBER;
  const members = useEmbedded ? null : await loadMembers();

  const byClient = new Map<string, ClientRow>();
  const unresolved: UnresolvedRow[] = [];
  let valueFieldPresent = 0;
  let valueFieldMissing = 0;

  for (const opp of kept) {
    let id: string | null = null;
    let name = "";
    let type = "Unknown";
    let rawValue: string | null = null;

    if (useEmbedded) {
      const embedded = (opp.member ?? undefined) as Json | undefined;
      id = embedded ? asString(embedded.id) : null;
      if (id) {
        name = memberName(embedded, id);
        type = memberType(embedded);
      }
    } else {
      const rawId = asString(opp[q.clientField]);
      rawValue = rawId;
      const match = rawId ? members?.get(rawId) : undefined;
      if (rawId && match) {
        id = rawId;
        name = memberName(match, rawId);
        type = memberType(match);
      }
    }

    // A missing value field must not read as a £0 job — record it as unknown
    // and let the diagnostics say how many are unknown.
    let value: number | null = null;
    if (q.valueField) {
      value = asNumber(opp[q.valueField]);
      if (value === null) valueFieldMissing++;
      else valueFieldPresent++;
    }

    if (!id) {
      unresolved.push({
        number: asString(opp.number),
        name: jobLabel(opp),
        date: asString(opp.starts_at),
        rawValue,
      });
      continue;
    }

    let row = byClient.get(id);
    if (!row) {
      row = { id, name, type, jobCount: 0, firstJob: null, lastJob: null, totalValue: null, jobs: [] };
      byClient.set(id, row);
    }
    row.jobs.push({
      number: asString(opp.number),
      name: jobLabel(opp),
      date: asString(opp.starts_at),
      value,
    });
  }

  if (q.valueField && valueFieldPresent === 0 && kept.length > 0) {
    warnings.push(
      `No opportunity carried a value in "${q.valueField}" — job values are shown as unknown rather than zero.`
    );
  } else if (q.valueField && valueFieldMissing > 0) {
    warnings.push(
      `${valueFieldMissing} of ${kept.length} opportunities had no value in "${q.valueField}"; totals cover the rest.`
    );
  }

  const clients = Array.from(byClient.values()).map((row) => {
    const dates = row.jobs.map((j) => j.date).filter((d): d is string => !!d).sort();
    const values = row.jobs.map((j) => j.value).filter((v): v is number => v !== null);
    return {
      ...row,
      jobCount: row.jobs.length,
      firstJob: dates[0]?.slice(0, 10) ?? null,
      lastJob: dates.length ? dates[dates.length - 1].slice(0, 10) : null,
      totalValue: values.length ? values.reduce((s, v) => s + v, 0) : null,
    };
  });

  clients.sort((a, b) => b.jobCount - a.jobCount || a.name.localeCompare(b.name));

  return {
    clients,
    unresolved,
    diagnostics: {
      opportunitiesFetched: items.length,
      pagesFetched: pages,
      reportedTotal,
      truncated,
      statusFilterHonoured,
      droppedByStatus,
      droppedByDate,
      valueFieldPresent,
      valueFieldMissing,
      warnings,
    },
  };
}
