import { useMemo } from "react";
import { useCity } from "../store/useCity";

const PANEL_BG = "rgba(16,22,48,0.66)";
const BORDER = "rgba(157,178,255,0.16)";
const TEXT = "#E7EBF8";
const MUTED = "#8790AE";
const ACCENT = "#9DB2FF";

const MAX_DEP_LIST = 12;

function healthColor(h: number): string {
  if (h >= 75) return "#3FD08A";
  if (h >= 45) return "#F2C94C";
  return "#F25C5C";
}

function churnLabel(c: number): string {
  if (c < 0.33) return "low";
  if (c < 0.66) return "med";
  return "high";
}

export function Inspector() {
  const graph = useCity((s) => s.graph);
  const selectedId = useCity((s) => s.selectedId);
  const missionFlowId = useCity((s) => s.missionFlowId);
  const select = useCity((s) => s.select);

  // Gate: only show when selected AND not in mission mode
  const show = selectedId !== null && missionFlowId === null && graph !== null;

  const node = useMemo(
    () => (show ? graph!.nodes.find((n) => n.id === selectedId) : undefined),
    [show, graph, selectedId],
  );

  // District info
  const district = useMemo(
    () => (node && graph ? graph.districts.find((d) => d.id === node.district || d.id === node.package) : undefined),
    [node, graph],
  );

  // Outgoing deps: edges where from === selectedId → these are files this file imports
  const outgoing = useMemo(() => {
    if (!show || !node || !graph) return [];
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    return graph.edges
      .filter((e) => e.kind === "import" && e.from === selectedId)
      .map((e) => nodeMap.get(e.to))
      .filter(Boolean) as typeof graph.nodes;
  }, [show, node, graph, selectedId]);

  // Incoming deps: edges where to === selectedId → these are files that import this file
  const incoming = useMemo(() => {
    if (!show || !node || !graph) return [];
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    return graph.edges
      .filter((e) => e.kind === "import" && e.to === selectedId)
      .map((e) => nodeMap.get(e.from))
      .filter(Boolean) as typeof graph.nodes;
  }, [show, node, graph, selectedId]);

  if (!show || !node) return null;

  const outSlice = outgoing.slice(0, MAX_DEP_LIST);
  const outMore = outgoing.length - outSlice.length;
  const inSlice = incoming.slice(0, MAX_DEP_LIST);
  const inMore = incoming.length - inSlice.length;

  return (
    <div
      style={{
        position: "fixed",
        top: 70,
        right: 16,
        zIndex: 20,
        width: 280,
        maxHeight: "76vh",
        overflowY: "auto",
        background: PANEL_BG,
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: "12px 14px 14px",
        boxShadow: "0 4px 24px rgba(0,0,0,0.45)",
        scrollbarWidth: "thin",
        scrollbarColor: `${BORDER} transparent`,
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: "monospace",
              fontSize: 13,
              fontWeight: 700,
              color: TEXT,
              wordBreak: "break-all",
              lineHeight: 1.3,
            }}
          >
            {node.name}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5, flexWrap: "wrap" }}>
            {/* District chip */}
            {district && (
              <span
                style={{
                  fontFamily: "monospace",
                  fontSize: 10,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: district.color + "33",
                  border: `1px solid ${district.color}55`,
                  color: district.color,
                  letterSpacing: "0.06em",
                  fontWeight: 600,
                }}
              >
                {district.name}
              </span>
            )}
            {/* Category */}
            <span
              style={{
                fontFamily: "monospace",
                fontSize: 10,
                color: MUTED,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              {node.category}
            </span>
          </div>
        </div>
        {/* Close button */}
        <button
          onClick={() => select(null)}
          style={{
            background: "none",
            border: `1px solid ${BORDER}`,
            borderRadius: 6,
            color: MUTED,
            cursor: "pointer",
            fontSize: 14,
            lineHeight: 1,
            padding: "2px 6px",
            flexShrink: 0,
            transition: "color 0.15s, border-color 0.15s",
          }}
          onMouseOver={(e) => { (e.currentTarget as HTMLButtonElement).style.color = TEXT; }}
          onMouseOut={(e) => { (e.currentTarget as HTMLButtonElement).style.color = MUTED; }}
          aria-label="Close inspector"
        >
          ×
        </button>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: BORDER, marginBottom: 10 }} />

      {/* Metrics grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "5px 12px",
          marginBottom: 10,
        }}
      >
        {[
          { label: "Lines", value: String(node.loc) },
          { label: "Complexity", value: String(node.complexity) },
          { label: "Imports in", value: String(node.fanIn) },
          { label: "Calls/imports out", value: String(node.fanOut) },
          { label: "Exports", value: String(node.exports) },
        ].map(({ label, value }) => (
          <div key={label}>
            <div style={{ fontSize: 10, color: MUTED, fontFamily: "monospace", marginBottom: 1 }}>{label}</div>
            <div style={{ fontSize: 12, color: TEXT, fontFamily: "monospace", fontWeight: 600 }}>{value}</div>
          </div>
        ))}

        {/* Health — colored */}
        <div>
          <div style={{ fontSize: 10, color: MUTED, fontFamily: "monospace", marginBottom: 1 }}>Health</div>
          <div style={{ fontSize: 12, fontFamily: "monospace", fontWeight: 600, color: healthColor(node.health) }}>
            {node.health}/100
          </div>
        </div>

        {/* Churn */}
        <div>
          <div style={{ fontSize: 10, color: MUTED, fontFamily: "monospace", marginBottom: 1 }}>Churn</div>
          <div style={{ fontSize: 12, color: TEXT, fontFamily: "monospace", fontWeight: 600 }}>
            {Math.round(node.churn * 100)}%{" "}
            <span style={{ fontSize: 10, color: MUTED }}>({churnLabel(node.churn)})</span>
          </div>
        </div>
      </div>

      {/* Dead code badge */}
      {node.dead && (
        <div
          style={{
            display: "inline-block",
            fontFamily: "monospace",
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.1em",
            padding: "3px 9px",
            borderRadius: 5,
            background: "rgba(242, 92, 92, 0.18)",
            border: "1px solid rgba(242, 92, 92, 0.4)",
            color: "#F25C5C",
            marginBottom: 10,
          }}
        >
          DEAD CODE
        </div>
      )}

      {/* Divider */}
      <div style={{ height: 1, background: BORDER, marginBottom: 10 }} />

      {/* Dependencies */}
      <div style={{ marginBottom: 10 }}>
        <div
          style={{
            fontSize: 10,
            color: MUTED,
            fontFamily: "monospace",
            letterSpacing: "0.1em",
            fontWeight: 700,
            textTransform: "uppercase",
            marginBottom: 6,
          }}
        >
          Dependencies
        </div>

        {/* Imports → (outgoing, amber) */}
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 10, fontFamily: "monospace", color: "#F2A93B", marginBottom: 4, display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ display: "inline-block", width: 8, height: 2, background: "#F2A93B", borderRadius: 1 }} />
            Imports →
          </div>
          {outSlice.length === 0 ? (
            <div style={{ fontSize: 11, color: MUTED, fontFamily: "monospace", paddingLeft: 13 }}>none</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingLeft: 13 }}>
              {outSlice.map((dep) => (
                <button
                  key={dep.id}
                  onClick={() => select(dep.id)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    textAlign: "left",
                    cursor: "pointer",
                    fontFamily: "monospace",
                    fontSize: 11,
                    color: ACCENT,
                    textDecoration: "underline",
                    textDecorationColor: "rgba(157,178,255,0.3)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: "100%",
                  }}
                  title={dep.file}
                >
                  {dep.name}
                </button>
              ))}
              {outMore > 0 && (
                <span style={{ fontSize: 10, color: MUTED, fontFamily: "monospace" }}>+{outMore} more</span>
              )}
            </div>
          )}
        </div>

        {/* ← Imported by (incoming, cyan) */}
        <div>
          <div style={{ fontSize: 10, fontFamily: "monospace", color: "#35D0E8", marginBottom: 4, display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ display: "inline-block", width: 8, height: 2, background: "#35D0E8", borderRadius: 1 }} />
            ← Imported by
          </div>
          {inSlice.length === 0 ? (
            <div style={{ fontSize: 11, color: MUTED, fontFamily: "monospace", paddingLeft: 13 }}>none</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingLeft: 13 }}>
              {inSlice.map((dep) => (
                <button
                  key={dep.id}
                  onClick={() => select(dep.id)}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    textAlign: "left",
                    cursor: "pointer",
                    fontFamily: "monospace",
                    fontSize: 11,
                    color: ACCENT,
                    textDecoration: "underline",
                    textDecorationColor: "rgba(157,178,255,0.3)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: "100%",
                  }}
                  title={dep.file}
                >
                  {dep.name}
                </button>
              ))}
              {inMore > 0 && (
                <span style={{ fontSize: 10, color: MUTED, fontFamily: "monospace" }}>+{inMore} more</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Code summary */}
      {node.code && node.code.trim().length > 0 && (
        <>
          <div style={{ height: 1, background: BORDER, marginBottom: 10 }} />
          <div
            style={{
              fontSize: 10,
              color: MUTED,
              fontFamily: "monospace",
              letterSpacing: "0.1em",
              fontWeight: 700,
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            Summary
          </div>
          <pre
            style={{
              margin: 0,
              fontFamily: "monospace",
              fontSize: 10,
              color: TEXT,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              background: "rgba(0,0,0,0.22)",
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              padding: "8px 10px",
              maxHeight: 140,
              overflowY: "auto",
              lineHeight: 1.5,
            }}
          >
            {node.code.trim()}
          </pre>
        </>
      )}

      {/* Road legend */}
      <div style={{ height: 1, background: BORDER, margin: "10px 0 8px" }} />
      <div style={{ display: "flex", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ display: "inline-block", width: 16, height: 2, background: "#F2A93B", borderRadius: 1 }} />
          <span style={{ fontFamily: "monospace", fontSize: 10, color: MUTED }}>imports</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ display: "inline-block", width: 16, height: 2, background: "#35D0E8", borderRadius: 1 }} />
          <span style={{ fontFamily: "monospace", fontSize: 10, color: MUTED }}>imported by</span>
        </div>
      </div>
    </div>
  );
}
