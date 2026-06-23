import { useMemo } from "react";
import type { CityGraph } from "../types/cityGraph";
import { useCity } from "../store/useCity";

interface Props {
  graph: CityGraph;
  path: string[];
}

/**
 * DOM overlay panel (right side) listing path steps when Mission Mode is active.
 * Shows flow name, flow description, and per-step label + desc with active-step highlight.
 * Active step index comes from the throttled `missionStep` store value (updated ~5/sec by Roads.tsx).
 */
export function MissionStepList({ graph, path }: Props) {
  const missionFlowId = useCity((s) => s.missionFlowId);
  const missionStep = useCity((s) => s.missionStep);

  const flow = useMemo(() => {
    if (!missionFlowId) return null;
    return graph.flows.find((f) => f.id === missionFlowId) ?? null;
  }, [missionFlowId, graph.flows]);

  if (path.length === 0 || !flow) return null;

  // steps is aligned 1:1 with flow.path (before dedup in Scene). Use flow.steps when available,
  // fall back to plain file ids for safety.
  const steps = flow.steps?.length ? flow.steps : path.map((id) => ({ file: id, label: id, desc: "" }));

  return (
    <div
      style={{
        position: "fixed",
        top: "50%",
        right: 20,
        transform: "translateY(-50%)",
        zIndex: 40,
        width: 240,
        maxHeight: "70vh",
        overflowY: "auto",
        background: "rgba(14, 18, 40, 0.88)",
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        border: "1px solid rgba(123, 140, 222, 0.3)",
        borderRadius: 12,
        padding: "12px 14px",
        boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
        scrollbarWidth: "none",
      }}
    >
      {/* Flow name header */}
      <div
        style={{
          fontFamily: "monospace",
          fontSize: 10,
          color: "#7B8CDE",
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: 4,
        }}
      >
        {flow.name}
      </div>

      {/* Flow description (endpoint summary) */}
      {flow.description && (
        <div
          style={{
            fontSize: 10,
            color: "#6070A0",
            marginBottom: 8,
            paddingBottom: 8,
            borderBottom: "1px solid rgba(123, 140, 222, 0.2)",
            lineHeight: 1.4,
          }}
        >
          {flow.description}
        </div>
      )}

      {/* Step list */}
      <ol style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {steps.map((step, idx) => {
          const isActive = idx === missionStep;
          const isPast = idx < missionStep;
          // future steps are muted, past slightly dimmed, active is bright
          const rowOpacity = isActive ? 1 : isPast ? 0.45 : 0.3;

          return (
            <li
              key={`${step.file}-${idx}`}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "5px 6px",
                marginBottom: 2,
                borderRadius: 6,
                opacity: rowOpacity,
                border: isActive
                  ? "1px solid rgba(123, 140, 222, 0.6)"
                  : "1px solid transparent",
                background: isActive
                  ? "rgba(123, 140, 222, 0.12)"
                  : "transparent",
                boxShadow: isActive ? "0 0 8px rgba(123, 140, 222, 0.2)" : "none",
                transition: "opacity 0.25s, background 0.25s, border-color 0.25s",
              }}
            >
              {/* Step number */}
              <span
                style={{
                  fontFamily: "monospace",
                  fontSize: 10,
                  color: isActive ? "#7B8CDE" : "#4A5070",
                  minWidth: 18,
                  paddingTop: 1,
                  flexShrink: 0,
                }}
              >
                {idx + 1}.
              </span>

              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                {/* Step label (monospace, route/function name) */}
                <span
                  style={{
                    fontFamily: "monospace",
                    fontSize: 11,
                    color: isActive ? "#C7D2FF" : "#8890B0",
                    wordBreak: "break-all",
                    lineHeight: 1.3,
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  {step.label}
                </span>

                {/* Step description (muted one-liner) */}
                {step.desc && (
                  <span
                    style={{
                      fontSize: 9.5,
                      color: isActive ? "#7B8CDE" : "#3A4060",
                      lineHeight: 1.35,
                      fontStyle: "italic",
                    }}
                  >
                    {step.desc}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
