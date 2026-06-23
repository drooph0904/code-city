import { useMemo } from "react";
import type { CityGraph } from "../types/cityGraph";
import { useCity } from "../store/useCity";

interface Props {
  graph: CityGraph;
  path: string[];
}

/**
 * DOM overlay panel (right side) listing path steps when Mission Mode is active.
 * Reads the active flow name from the store so we can show the route header.
 */
export function MissionStepList({ graph, path }: Props) {
  const missionFlowId = useCity((s) => s.missionFlowId);

  const flowName = useMemo(() => {
    if (!missionFlowId) return null;
    return graph.flows.find((f) => f.id === missionFlowId)?.name ?? null;
  }, [missionFlowId, graph.flows]);

  const nodeMap = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  if (path.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: "50%",
        right: 20,
        transform: "translateY(-50%)",
        zIndex: 40,
        width: 220,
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
      {/* Route header */}
      {flowName && (
        <div
          style={{
            fontFamily: "monospace",
            fontSize: 10,
            color: "#7B8CDE",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 8,
            paddingBottom: 8,
            borderBottom: "1px solid rgba(123, 140, 222, 0.2)",
          }}
        >
          {flowName}
        </div>
      )}

      {/* Step list */}
      <ol style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {path.map((id, idx) => {
          const node = nodeMap.get(id);
          const name = node?.name ?? id;
          return (
            <li
              key={id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "4px 0",
                borderBottom: idx < path.length - 1 ? "1px solid rgba(123, 140, 222, 0.08)" : "none",
              }}
            >
              {/* Step number */}
              <span
                style={{
                  fontFamily: "monospace",
                  fontSize: 10,
                  color: "#7B8CDE",
                  minWidth: 18,
                  paddingTop: 1,
                  flexShrink: 0,
                }}
              >
                {idx + 1}.
              </span>
              {/* File name */}
              <span
                style={{
                  fontFamily: "monospace",
                  fontSize: 11,
                  color: "#C7D2FF",
                  wordBreak: "break-all",
                  lineHeight: 1.4,
                }}
              >
                {name}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
