import { useMemo, useState } from "react";

// Legacy AI-style labels (used for filters + tooltips)
const labelClass = {
  ai: "bg-yellow-100",
  mixed: "bg-gray-100",
  human: "bg-green-100",
};

const labelTitle = {
  ai: "AI-generated",
  mixed: "Mixed",
  human: "Human-written",
};

// Standardized similarity → color mapping
const getColor = (sim) => {
  const v = typeof sim === "number" ? sim : Number(sim ?? 0);
  if (v < 30) return "bg-[#16a34a]/20";
  if (v < 60) return "bg-[#eab308]/25";
  if (v < 80) return "bg-[#dc2626]/20";
  return "bg-[#7f1d1d] text-white";
};

function spanClass(seg) {
  if (seg && seg.similarity_score != null) {
    return ["inline rounded-md px-2 py-1 text-sm", getColor(seg.similarity_score)].join(" ");
  }
  const lab = seg?.label === "mixed" || seg?.label === "human" || seg?.label === "ai" ? seg.label : "human";
  return ["inline rounded-md px-2 py-1 text-sm text-gray-900", labelClass[lab] || "bg-gray-50"].join(" ");
}

function spanTitle(seg) {
  const sim = seg?.similarity_score;
  const lab = seg?.label === "mixed" || seg?.label === "human" || seg?.label === "ai" ? seg.label : "human";
  const base = labelTitle[lab] || "";
  if (sim == null) return base;
  const pct = Number(sim).toFixed(1);
  return base ? `${base} — ${pct}% similarity` : `${pct}% similarity`;
}

export default function TextHighlighter({ segments = [] }) {
  const [filter, setFilter] = useState("all");
  const [aiOnly, setAiOnly] = useState(false);

  const list = useMemo(() => {
    const s = Array.isArray(segments) ? segments : [];
    let out = s.filter((x) => x && typeof x.text === "string");
    if (aiOnly) out = out.filter((x) => x.label === "ai");
    else if (filter !== "all") out = out.filter((x) => x.label === filter);
    return out;
  }, [segments, filter, aiOnly]);

  if (!segments || segments.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50/80 px-3 py-4 text-sm text-gray-500">
        Run a scan to see sentence-level highlights.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {["all", "ai", "human", "mixed"].map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setFilter(key);
              setAiOnly(false);
            }}
            className={[
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
              filter === key && !aiOnly ? "bg-[#16a34a] text-white shadow-sm" : "bg-gray-100 text-gray-700 hover:bg-gray-200",
            ].join(" ")}
          >
            {key === "all" ? "All" : key === "ai" ? "AI" : key === "human" ? "Human" : "Mixed"}
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-gray-600">
          <input type="checkbox" checked={aiOnly} onChange={(e) => setAiOnly(e.target.checked)} className="rounded border-gray-300" />
          Show AI sentences only
        </label>
      </div>

      <div className="rounded-xl border border-gray-100 bg-white/90 p-3 leading-relaxed">
        {list.map((seg, i) => (
          <span key={`${i}-${seg.text.slice(0, 12)}`} title={spanTitle(seg)} className={spanClass(seg)}>
            {seg.text}
            {i < list.length - 1 ? " " : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
