import { useCity } from "../store/useCity";
import type { ColorMode } from "../store/useCity";

const PANEL_BG = "rgba(16,22,48,0.66)";
const BORDER = "rgba(157,178,255,0.16)";
const TEXT = "#E7EBF8";
const MUTED = "#8790AE";
const CHECK_COLOR = "#9DB2FF";

type LayerKey = "districts" | "routes" | "roads" | "traffic";

const VISIBILITY_ROWS: { key: LayerKey; label: string }[] = [
  { key: "districts", label: "Districts" },
  { key: "routes",    label: "Routes" },
  { key: "roads",     label: "Roads" },
  { key: "traffic",   label: "Traffic" },
];

const COLOR_ROWS: { mode: ColorMode; label: string }[] = [
  { mode: "techdebt", label: "Tech-debt" },
  { mode: "churn",    label: "Churn" },
  { mode: "deadcode", label: "Dead code" },
];

function CheckRow({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        cursor: "pointer",
        color: TEXT,
        fontSize: 12,
        fontFamily: "monospace",
        userSelect: "none",
        padding: "3px 0",
      }}
    >
      {/* Custom checkbox */}
      <span
        style={{
          width: 14,
          height: 14,
          borderRadius: 3,
          border: `1.5px solid ${checked ? CHECK_COLOR : BORDER}`,
          background: checked ? CHECK_COLOR : "rgba(157,178,255,0.06)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          transition: "background 0.15s, border-color 0.15s",
        }}
        onClick={onChange}
      >
        {checked && (
          <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
            <path d="M1 3l2.5 2.5L8 1" stroke="#0E1228" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      {label}
    </label>
  );
}

export function LayersPanel() {
  const layers = useCity((s) => s.layers);
  const colorMode = useCity((s) => s.colorMode);
  const toggleLayer = useCity((s) => s.toggleLayer);
  const setColorMode = useCity((s) => s.setColorMode);

  return (
    <div
      style={{
        position: "fixed",
        top: 70,
        left: 16,
        zIndex: 20,
        background: PANEL_BG,
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: "10px 14px 12px",
        minWidth: 148,
        boxShadow: "0 4px 24px rgba(0,0,0,0.45)",
      }}
    >
      {/* Header */}
      <div
        style={{
          color: MUTED,
          fontSize: 10,
          fontFamily: "monospace",
          letterSpacing: "0.14em",
          fontWeight: 700,
          textTransform: "uppercase",
          marginBottom: 8,
        }}
      >
        Layers
      </div>

      {/* Visibility section */}
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {VISIBILITY_ROWS.map(({ key, label }) => (
          <CheckRow
            key={key}
            checked={layers[key]}
            label={label}
            onChange={() => toggleLayer(key)}
          />
        ))}
      </div>

      {/* Divider */}
      <div
        style={{
          height: 1,
          background: BORDER,
          margin: "8px 0",
        }}
      />

      {/* Color mode section */}
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        {COLOR_ROWS.map(({ mode, label }) => (
          <CheckRow
            key={mode}
            checked={colorMode === mode}
            label={label}
            onChange={() => setColorMode(mode)}
          />
        ))}
      </div>
    </div>
  );
}
