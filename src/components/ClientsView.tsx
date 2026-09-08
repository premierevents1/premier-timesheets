"use client";

import { useCallback, useEffect, useState } from "react";

const secStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 };
const lblStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 };
const inputStyle: React.CSSProperties = { width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", fontSize: 15, boxSizing: "border-box", background: "#fff", fontFamily: "inherit" };
const btnStyle: React.CSSProperties = { width: "100%", padding: "15px 0", borderRadius: 14, border: "none", background: "#e63946", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 16px rgba(230,57,70,.25)", fontFamily: "inherit" };
const cardStyle: React.CSSProperties = { background: "#fff", borderRadius: 14, padding: 16, marginBottom: 16, border: "1px solid #eaeaea" };
const thStyle: React.CSSProperties = { textAlign: "left", padding: "8px 10px", fontSize: 11, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 0.6, borderBottom: "1px solid #eaeaea" };
const tdStyle: React.CSSProperties = { padding: "8px 10px", fontSize: 13, borderBottom: "1px solid #f2f2f2" };

interface StatusOption { status: number; name: string; count: number }
interface FieldExample { name: string; type: string }
interface Preview {
  sampled: number;
  statusBreakdown: StatusOption[];
  embedded: { available: boolean; field: string; resolvedOn: number; examples: FieldExample[] };
  clientFieldCandidates: { field: string; resolvedOn: number; examples: FieldExample[] }[];
  valueFieldCandidates: { field: string; presentOn: number; example: number | null }[];
  sample: Record<string, unknown> | null;
  note?: string;
}
interface ClientRow {
  id: string; name: string; type: string; jobCount: number;
  firstJob: string | null; lastJob: string | null; totalValue: number | null;
}
interface UnresolvedRow { number: string | null; name: string; date: string | null }
interface Result {
  clients: ClientRow[];
  totals: { clients: number; jobs: number; unresolved: number };
  unresolved: UnresolvedRow[];
  unresolvedTruncated: boolean;
  diagnostics: {
    opportunitiesFetched: number; pagesFetched: number; reportedTotal: number | null;
    truncated: boolean; valueFieldMissing: number; warnings: string[];
  };
}

function money(value: number | null) {
  if (value === null) return "—";
  return "£" + value.toLocaleString("en-GB", { maximumFractionDigits: 0 });
}

export default function ClientsView() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [from, setFrom] = useState("2024-01-01");
  const [to, setTo] = useState("");
  const [statuses, setStatuses] = useState<number[]>([]);
  const [clientField, setClientField] = useState("member");
  const [valueField, setValueField] = useState("");

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/clients/preview");
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) { setError(data.error ?? "Could not reach Current RMS."); return; }

        setPreview(data as Preview);
        // Pick statuses by their real labels rather than assuming which
        // numbers Current RMS uses for Order and Completed.
        setStatuses(
          (data.statusBreakdown as StatusOption[])
            .filter((s) => /order|complete/i.test(s.name))
            .map((s) => s.status)
        );
        if (data.embedded?.available) setClientField(data.embedded.field);
        else if (data.clientFieldCandidates?.length) setClientField(data.clientFieldCandidates[0].field);
        if (data.valueFieldCandidates?.length) {
          const exTax = data.valueFieldCandidates.find((v: { field: string }) => /ex_tax|excluding/i.test(v.field));
          setValueField((exTax ?? data.valueFieldCandidates[0]).field);
        }
      } catch {
        if (!cancelled) setError("Could not reach Current RMS.");
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const params = useCallback(() => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (statuses.length) p.set("statuses", statuses.join(","));
    p.set("clientField", clientField);
    if (valueField) p.set("valueField", valueField);
    return p;
  }, [from, to, statuses, clientField, valueField]);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients?${params()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "The pull failed.");
      setResult(data as Result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The pull failed.");
    }
    setRunning(false);
  }

  async function download() {
    const res = await fetch(`/api/clients/export?${params()}`);
    if (!res.ok) { setError("Could not build the CSV."); return; }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `premier_clients_${from || "all"}_${to || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function toggleStatus(status: number) {
    setStatuses((prev) => prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]);
  }

  return (
    <div style={{ padding: 18 }}>
      <div style={secStyle}>Client list</div>
      <div style={{ fontSize: 13, color: "#888", marginBottom: 16, lineHeight: 1.5 }}>
        Builds the client list from Current RMS opportunities. Requests go through this
        server, so the API key never reaches the browser.
      </div>

      {error && (
        <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#b91c1c", marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loadingPreview && <div style={{ fontSize: 13, color: "#888" }}>Checking the connection…</div>}

      {preview && (
        <>
          <div style={cardStyle}>
            <div style={lblStyle}>Confirmed against {preview.sampled} live records</div>

            <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <div style={lblStyle}>From</div>
                <input type="date" style={inputStyle} value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={lblStyle}>To</div>
                <input type="date" style={inputStyle} value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>

            <div style={lblStyle}>Statuses in use</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
              {preview.statusBreakdown.map((s) => {
                const on = statuses.includes(s.status);
                return (
                  <button
                    key={s.status}
                    onClick={() => toggleStatus(s.status)}
                    style={{
                      padding: "7px 12px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit",
                      fontSize: 13, fontWeight: 600,
                      border: `1px solid ${on ? "#e63946" : "#ddd"}`,
                      background: on ? "#fdf2f3" : "#fff",
                      color: on ? "#e63946" : "#555",
                    }}
                  >
                    {s.name} <span style={{ opacity: 0.6 }}>({s.status})</span>
                  </button>
                );
              })}
              {!preview.statusBreakdown.length && <span style={{ fontSize: 13, color: "#888" }}>No statuses found in the sample.</span>}
            </div>

            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={lblStyle}>Client field</div>
                <select style={inputStyle} value={clientField} onChange={(e) => setClientField(e.target.value)}>
                  {preview.embedded.available && (
                    <option value={preview.embedded.field}>
                      member (embedded) — {preview.embedded.resolvedOn}/{preview.sampled}
                    </option>
                  )}
                  {preview.clientFieldCandidates.map((c) => (
                    <option key={c.field} value={c.field}>
                      {c.field} — {c.resolvedOn}/{preview.sampled}
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: 12, color: "#888", marginTop: 6 }}>
                  {(preview.embedded.available ? preview.embedded.examples : preview.clientFieldCandidates[0]?.examples ?? [])
                    .map((x) => `${x.name} (${x.type})`).join(", ") || "No client names resolved from the sample."}
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={lblStyle}>Value field</div>
                <select style={inputStyle} value={valueField} onChange={(e) => setValueField(e.target.value)}>
                  <option value="">No value — job counts only</option>
                  {preview.valueFieldCandidates.map((v) => (
                    <option key={v.field} value={v.field}>
                      {v.field} — set on {v.presentOn}/{preview.sampled}
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: 12, color: "#888", marginTop: 6 }}>
                  Jobs with nothing in this field are counted as unknown, never as £0.
                </div>
              </div>
            </div>

            {preview.sample && (
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: "pointer", fontSize: 13, color: "#888" }}>Raw opportunity record</summary>
                <pre style={{ fontSize: 11, background: "#fafafa", border: "1px solid #eee", borderRadius: 8, padding: 10, overflow: "auto", maxHeight: 280 }}>
                  {JSON.stringify(preview.sample, null, 2)}
                </pre>
              </details>
            )}
          </div>

          <button style={{ ...btnStyle, opacity: running ? 0.45 : 1, marginBottom: 16 }} onClick={run} disabled={running}>
            {running ? "Pulling…" : "Pull client list"}
          </button>
        </>
      )}

      {result && (
        <div style={cardStyle}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>
            {result.totals.clients} clients across {result.totals.jobs} jobs
            {result.totals.unresolved > 0 && ` · ${result.totals.unresolved} unmatched`}
          </div>

          {result.diagnostics.warnings.map((w, i) => (
            <div key={i} style={{ background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 10, padding: "9px 12px", fontSize: 12.5, color: "#92400e", marginBottom: 8 }}>
              {w}
            </div>
          ))}

          <div style={{ fontSize: 12, color: "#aaa", marginBottom: 12 }}>
            {result.diagnostics.opportunitiesFetched} opportunities over {result.diagnostics.pagesFetched} page
            {result.diagnostics.pagesFetched === 1 ? "" : "s"}
            {result.diagnostics.reportedTotal !== null && ` · Current RMS reported ${result.diagnostics.reportedTotal}`}
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={thStyle}>Client</th>
                  <th style={thStyle}>Type</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>Jobs</th>
                  <th style={thStyle}>First</th>
                  <th style={thStyle}>Last</th>
                  <th style={{ ...thStyle, textAlign: "right" }}>Total ex tax</th>
                </tr>
              </thead>
              <tbody>
                {result.clients.map((c) => (
                  <tr key={c.id}>
                    <td style={tdStyle}>{c.name}</td>
                    <td style={{ ...tdStyle, color: "#888" }}>{c.type}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{c.jobCount}</td>
                    <td style={{ ...tdStyle, color: "#888" }}>{c.firstJob ?? "—"}</td>
                    <td style={{ ...tdStyle, color: "#888" }}>{c.lastJob ?? "—"}</td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>{money(c.totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!result.clients.length && (
            <div style={{ fontSize: 13, color: "#888", padding: "12px 0" }}>No clients matched these filters.</div>
          )}

          {result.unresolved.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer", fontSize: 13, color: "#888" }}>
                {result.totals.unresolved} opportunities with no client — review manually
              </summary>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
                <tbody>
                  {result.unresolved.map((o, i) => (
                    <tr key={i}>
                      <td style={{ ...tdStyle, color: "#888", width: 90 }}>{o.number ?? "—"}</td>
                      <td style={tdStyle}>{o.name}</td>
                      <td style={{ ...tdStyle, color: "#888", width: 110 }}>{o.date ? o.date.slice(0, 10) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.unresolvedTruncated && (
                <div style={{ fontSize: 12, color: "#aaa", marginTop: 6 }}>Showing the first 200.</div>
              )}
            </details>
          )}

          <button style={{ ...btnStyle, marginTop: 14 }} onClick={download}>Download CSV</button>
        </div>
      )}
    </div>
  );
}
