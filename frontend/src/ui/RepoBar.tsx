import { useState } from "react";
import { useCity } from "../store/useCity";

export function RepoBar({ defaultRepo }: { defaultRepo: string }) {
  const [value, setValue] = useState(defaultRepo);
  const load = useCity((s) => s.load);
  const loading = useCity((s) => s.loading);
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); load(value.trim()); }}
      style={{ position: "absolute", top: 16, left: 16, display: "flex", gap: 8, zIndex: 10 }}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="owner/name or /local/path"
        style={{ width: 360, padding: "8px 12px", borderRadius: 8, border: "1px solid #2a335c",
                 background: "rgba(10,14,30,.8)", color: "#E7EBF8", fontFamily: "monospace", fontSize: 13 }}
      />
      <button type="submit" disabled={loading}
        style={{ padding: "8px 14px", borderRadius: 8, border: 0, fontWeight: 600,
                 background: "#9DB2FF", color: "#0E1228", cursor: "pointer" }}>
        {loading ? "Analyzing…" : "Analyze"}
      </button>
    </form>
  );
}
