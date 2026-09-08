import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  asNumber,
  asString,
  crmsGet,
  CurrentRmsError,
  loadMembers,
  memberName,
  memberType,
  type Json,
} from "@/lib/current-rms";
import { EMBEDDED_MEMBER, opportunityParams, parseClientListQuery } from "@/lib/client-list";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SAMPLE_PAGES = 3;
const SAMPLE_PER_PAGE = 100;
const VALUE_FIELD_PATTERN = /charge|price|total|value|revenue|amount/i;

/**
 * Inspects real opportunity records so the client and value fields can be
 * confirmed against live data instead of guessed. Deliberately unfiltered by
 * status: the point is to show which statuses this account actually uses.
 */
export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const query = parseClientListQuery(new URL(req.url).searchParams);

  try {
    const sample: Json[] = [];
    for (let page = 1; page <= SAMPLE_PAGES; page++) {
      const data = await crmsGet("/opportunities", {
        filtermode: "all",
        "q[s][]": "starts_at desc",
        page,
        per_page: SAMPLE_PER_PAGE,
      });
      const batch = Array.isArray(data.opportunities) ? (data.opportunities as Json[]) : [];
      sample.push(...batch);
      if (batch.length < SAMPLE_PER_PAGE) break;
    }

    if (!sample.length) {
      return NextResponse.json({
        sampled: 0,
        statusBreakdown: [],
        embedded: { available: false, resolvedOn: 0, examples: [] },
        clientFieldCandidates: [],
        valueFieldCandidates: [],
        sample: null,
        note: "Current RMS returned no opportunities at all for this account.",
      });
    }

    // Which statuses this account actually uses, with their labels — so the
    // caller ticks real statuses rather than hard-coded numbers.
    const statusCounts = new Map<number, { status: number; name: string; count: number }>();
    for (const opp of sample) {
      const status = asNumber(opp.status);
      if (status === null) continue;
      const existing = statusCounts.get(status);
      if (existing) existing.count++;
      else
        statusCounts.set(status, {
          status,
          name: asString(opp.status_name) ?? `Status ${status}`,
          count: 1,
        });
    }
    const statusBreakdown = Array.from(statusCounts.values()).sort((a, b) => a.status - b.status);

    // Preferred path: the opportunity already embeds its member, so no join
    // against the Members table is needed at all.
    const embeddedExamples: { name: string; type: string }[] = [];
    let embeddedResolved = 0;
    for (const opp of sample) {
      const member = (opp.member ?? undefined) as Json | undefined;
      const id = member ? asString(member.id) : null;
      if (!id) continue;
      embeddedResolved++;
      if (embeddedExamples.length < 3) {
        embeddedExamples.push({ name: memberName(member, id), type: memberType(member) });
      }
    }

    // Fall back to testing every *_id field against the Members table, but
    // only pay for that pull when the embedded object isn't there.
    const clientFieldCandidates: {
      field: string;
      resolvedOn: number;
      examples: { name: string; type: string }[];
    }[] = [];

    if (embeddedResolved === 0) {
      const members = await loadMembers();
      const idFields = new Set<string>();
      for (const opp of sample) {
        for (const key of Object.keys(opp)) {
          if (key.endsWith("_id") && opp[key] != null) idFields.add(key);
        }
      }
      for (const field of Array.from(idFields)) {
        let resolvedOn = 0;
        const examples: { name: string; type: string }[] = [];
        for (const opp of sample) {
          const id = asString(opp[field]);
          if (!id) continue;
          const match = members.get(id);
          if (!match) continue;
          resolvedOn++;
          if (examples.length < 3) {
            examples.push({ name: memberName(match, id), type: memberType(match) });
          }
        }
        if (resolvedOn > 0) clientFieldCandidates.push({ field, resolvedOn, examples });
      }
      clientFieldCandidates.sort((a, b) => b.resolvedOn - a.resolvedOn);
    }

    // Candidate money fields, with how often they actually carry a number —
    // a field that is present but always null would total to a silent zero.
    const valueFields = new Map<string, { field: string; presentOn: number; example: number | null }>();
    for (const opp of sample) {
      for (const key of Object.keys(opp)) {
        if (!VALUE_FIELD_PATTERN.test(key)) continue;
        const value = asNumber(opp[key]);
        const entry = valueFields.get(key) ?? { field: key, presentOn: 0, example: null };
        if (value !== null) {
          entry.presentOn++;
          if (entry.example === null) entry.example = value;
        }
        valueFields.set(key, entry);
      }
    }
    const valueFieldCandidates = Array.from(valueFields.values())
      .filter((v) => v.presentOn > 0)
      .sort((a, b) => b.presentOn - a.presentOn);

    return NextResponse.json({
      sampled: sample.length,
      statusBreakdown,
      embedded: {
        available: embeddedResolved > 0,
        field: EMBEDDED_MEMBER,
        resolvedOn: embeddedResolved,
        examples: embeddedExamples,
      },
      clientFieldCandidates,
      valueFieldCandidates,
      sample: sample[0],
      appliedFilters: opportunityParams(query),
    });
  } catch (e) {
    if (e instanceof CurrentRmsError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
