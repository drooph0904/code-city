import { useMemo } from "react";
import { useCity } from "../store/useCity";
import type { Flow } from "../types/cityGraph";

/** Deduplicate flows by name, keeping first occurrence. */
function dedupeFlows(flows: Flow[]): Flow[] {
  const seen = new Set<string>();
  return flows.filter((f) => {
    if (seen.has(f.name)) return false;
    seen.add(f.name);
    return true;
  });
}

const PERIWINKLE = "#7B8CDE";

export function RouteDock() {
  const graph = useCity((s) => s.graph);
  const missionFlowId = useCity((s) => s.missionFlowId);
  const setMissionFlow = useCity((s) => s.setMissionFlow);

  const flows = useMemo(() => dedupeFlows(graph?.flows ?? []), [graph?.flows]);

  if (!graph || flows.length === 0) return null;

  const isMission = missionFlowId !== null;

  function handleChipClick(flow: Flow) {
    setMissionFlow(flow.id);
  }

  function handlePrimaryClick() {
    if (isMission) {
      setMissionFlow(null);
    } else {
      setMissionFlow(flows[0].id);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 14px",
        borderRadius: 16,
        background: "rgba(14, 18, 40, 0.82)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: `1px solid ${isMission ? PERIWINKLE : "rgba(123, 140, 222, 0.25)"}`,
        boxShadow: isMission
          ? `0 0 18px rgba(123, 140, 222, 0.35)`
          : "0 4px 24px rgba(0,0,0,0.45)",
        maxWidth: "calc(100vw - 40px)",
        transition: "border-color 0.2s, box-shadow 0.2s",
      }}
    >
      {/* Leading label */}
      <span
        style={{
          fontFamily: "monospace",
          fontSize: 11,
          color: "#606880",
          whiteSpace: "nowrap",
          flexShrink: 0,
          letterSpacing: "0.04em",
        }}
      >
        ⌘ Trace a route
      </span>

      {/* Divider */}
      <div style={{ width: 1, height: 20, background: "rgba(123, 140, 222, 0.2)", flexShrink: 0 }} />

      {/* Chips row — scrollable if overflowing */}
      <div
        style={{
          display: "flex",
          gap: 6,
          overflowX: "auto",
          maxWidth: "min(520px, 55vw)",
          paddingBottom: 2,
          scrollbarWidth: "none",
        }}
      >
        {flows.map((flow) => {
          const active = missionFlowId === flow.id;
          return (
            <button
              key={flow.id}
              onClick={() => handleChipClick(flow)}
              style={{
                fontFamily: "monospace",
                fontSize: 11,
                whiteSpace: "nowrap",
                padding: "4px 10px",
                borderRadius: 8,
                border: `1px solid ${active ? PERIWINKLE : "rgba(123, 140, 222, 0.3)"}`,
                background: active
                  ? "rgba(123, 140, 222, 0.22)"
                  : "rgba(123, 140, 222, 0.06)",
                color: active ? "#C7D2FF" : "#8790AE",
                cursor: "pointer",
                transition: "background 0.15s, border-color 0.15s, color 0.15s",
                boxShadow: active ? `0 0 8px rgba(123, 140, 222, 0.3)` : "none",
                flexShrink: 0,
              }}
            >
              {flow.name}
            </button>
          );
        })}
      </div>

      {/* Divider */}
      <div style={{ width: 1, height: 20, background: "rgba(123, 140, 222, 0.2)", flexShrink: 0 }} />

      {/* Primary button */}
      <button
        onClick={handlePrimaryClick}
        style={{
          fontFamily: "monospace",
          fontSize: 11,
          whiteSpace: "nowrap",
          flexShrink: 0,
          padding: "5px 12px",
          borderRadius: 8,
          border: `1px solid ${isMission ? "#F25C5C" : PERIWINKLE}`,
          background: isMission
            ? "rgba(242, 92, 92, 0.18)"
            : `rgba(123, 140, 222, 0.22)`,
          color: isMission ? "#FF9999" : "#C7D2FF",
          cursor: "pointer",
          fontWeight: 600,
          letterSpacing: "0.02em",
          transition: "background 0.15s, border-color 0.15s, color 0.15s",
        }}
      >
        {isMission ? "Exit Mission Mode" : "Enter Mission Mode"}
      </button>
    </div>
  );
}
