import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { API_BASE } from "../api.js";
import UploadComponent from "../components/UploadComponent.jsx";
import AIDetectionSummary from "../components/AIDetectionSummary.jsx";
import TextHighlighter from "../components/TextHighlighter.jsx";
import Toast from "../components/Toast.jsx";

const SAMPLE_TEXT = `Machine learning enables computers to learn from data without being explicitly programmed for every task. Natural language processing helps machines understand, interpret, and generate human language.`;

const initialResult = {
  plagiarism_score: null,
  composite_plagiarism_score: null,
  semantic_similarity_pct: null,
  grammar: "—",
  spelling: "—",
  punctuation: "—",
  readability: "—",
  word_choice: "—",
  ai_detection: "—",
  sources: [],
  metrics: null,
  ai_detection_summary: { ai: 0, mixed: 0, human: 0 },
  sentence_segments: [],
};

export default function Home() {
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(initialResult);
  const [scanned, setScanned] = useState(false);
  const [toast, setToast] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const firstTextAt = useRef(null);
  const mountAt = useRef(Date.now());

  useEffect(() => {
    if (text.trim().length > 0 && firstTextAt.current === null) {
      firstTextAt.current = Date.now();
    }
    if (!text.trim()) {
      firstTextAt.current = null;
      setScanned(false);
    }
  }, [text]);

  const onFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setFileName(f.name);
      if (firstTextAt.current === null) {
        firstTextAt.current = Date.now();
      }
    } else {
      setFile(null);
      setFileName("");
    }
  };

  const clearFile = useCallback(() => {
    setFile(null);
    setFileName("");
  }, []);

  const handleClear = useCallback(() => {
    setText("");
    setFile(null);
    setFileName("");
    setError("");
    setResult(initialResult);
    firstTextAt.current = null;
    setScanned(false);
    setToast("Text cleared successfully");
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const canScan = Boolean(text.trim() || file);

  const scan = async () => {
    setError("");
    if (!canScan) {
      setError("Paste text or upload a file before scanning.");
      return;
    }
    setLoading(true);
    const form = new FormData();
    form.append("text", text);
    if (file) form.append("file", file);

    const start = firstTextAt.current ?? mountAt.current;
    const elapsed_ms = Math.max(50, Date.now() - start);
    form.append("elapsed_ms", String(elapsed_ms));

    const words = text.trim().split(/\s+/).filter(Boolean);
    const paste_size = words.length;
    const typing_speed = paste_size / (elapsed_ms / 1000);
    form.append(
      "behavior",
      JSON.stringify({
        typing_speed,
        paste_size,
      })
    );

    try {
      const { data } = await axios.post(`${API_BASE}/api/check`, form, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120000,
      });
      const summary = data.ai_detection_summary || {};
      setResult({
        plagiarism_score: data.plagiarism_score ?? null,
        composite_plagiarism_score: data.composite_plagiarism_score ?? null,
        semantic_similarity_pct: data.semantic_similarity_pct ?? null,
        grammar: data.grammar ?? "—",
        spelling: data.spelling ?? "—",
        punctuation: data.punctuation ?? "—",
        readability: data.readability ?? "—",
        word_choice: data.word_choice ?? "—",
        ai_detection: data.ai_detection ?? "—",
        sources: Array.isArray(data.sources) ? data.sources : [],
        metrics: data.metrics ?? null,
        ai_detection_summary: {
          ai: Number(summary.ai) || 0,
          mixed: Number(summary.mixed) || 0,
          human: Number(summary.human) || 0,
        },
        sentence_segments: Array.isArray(data.sentence_segments) ? data.sentence_segments : [],
      });
      setScanned(true);
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.message ||
        "Request failed. Is the backend running?";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  };

  const trySample = () => {
    setText(SAMPLE_TEXT);
    clearFile();
    setError("");
    firstTextAt.current = Date.now();
  };

  const scoreColor = (score) => {
    if (score == null) return "text-gray-500";
    if (score >= 80) return "text-[#7f1d1d]";
    if (score >= 60) return "text-[#dc2626]";
    if (score >= 30) return "text-[#eab308]";
    return "text-[#16a34a]";
  };

  const labelColor = (score) => {
    if (score == null) return "text-gray-700";
    if (score >= 80) return "text-[#7f1d1d]";
    if (score >= 60) return "text-[#dc2626]";
    if (score >= 30) return "text-[#eab308]";
    return "text-[#16a34a]";
  };

  const normalizeAiLabel = (raw) => {
    const s = String(raw || "").toLowerCase();
    if (s.includes("human")) return "Human Written";
    if (s.includes("edit")) return "Edited";
    if (s.includes("ai") || s.includes("copied")) return "Likely AI";
    return raw || "—";
  };

  const handleDownloadReport = async () => {
    if (!scanned || !result.sentence_segments?.length) {
      setError("Run a scan with analyzable sentences first.");
      return;
    }
    setDownloading(true);
    setError("");
    try {
      const similarityResults = (result.sentence_segments || []).map((s) => ({
        sentence: s.text,
        similarity_score: s.similarity_score ?? 0,
      }));

      const topSources = (Array.isArray(result.sources) ? result.sources : [])
        .filter((s) => s && s.url)
        .map((s) => ({ url: s.url, score: typeof s.similarity === "number" ? s.similarity : Number(s.similarity || 0) }))
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, 10);

      const plagiarismScore = Number(result.plagiarism_score) || 0;
      const maxSimilarity = Number(result.semantic_similarity_pct) || 0;
      const aiProb = Number(result.ai_detection_summary?.ai) || 0;

      const payload = {
        input_text: text,
        similarity_results: similarityResults,
        avg_similarity: 0,
        max_similarity: maxSimilarity,
        keyword_overlap: 0,
        final_score: plagiarismScore,
        ai_probability: aiProb,
        ai_label: normalizeAiLabel(result.ai_detection),
        top_sources: topSources,
      };

      const res = await axios({
        url: `${API_BASE}/api/generate-report`,
        method: "POST",
        responseType: "blob",
        data: payload,
        timeout: 120000,
        headers: { "Content-Type": "application/json" },
      });

      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `report_${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setToast("Report downloaded");
      window.setTimeout(() => setToast(null), 3000);
    } catch (err) {
      // Non-blocking, just surface a friendly message.
      const msg = err.response?.data?.detail || err.message || "Report generation failed.";
      setError(typeof msg === "string" ? msg : "Report generation failed.");
      // eslint-disable-next-line no-console
      console.error("Report generation failed:", err);
    } finally {
      setDownloading(false);
    }
  };

  const showUpload = !scanned;

  const typingSpeed = Number(result.metrics?.typing_speed) || 0;
  const pasteSize = Number(result.metrics?.paste_size) || 0;

  return (
    <>
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 text-center animate-fade-in">
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Check originality in seconds</h1>
        <p className="mt-2 text-gray-600">
          
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-6 shadow-lg transition duration-300 hover:shadow-xl">
          <label className="mb-2 block text-sm font-medium text-gray-700">Your text</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your essay, article, or assignment here..."
            rows={14}
            className="w-full resize-y rounded-xl border border-gray-200 bg-gray-50/80 p-4 text-sm leading-relaxed text-gray-900 shadow-inner outline-none ring-0 transition duration-200 focus:border-[#16a34a] focus:ring-2 focus:ring-[#16a34a]/30"
          />

          {showUpload && (
            <UploadComponent fileName={fileName} onFileChange={onFileChange} onClearFile={clearFile} onClearText={handleClear} />
          )}

          {scanned && (
            <p className="mt-3 text-xs text-gray-500">File upload hidden after scan. Clear the text to upload again.</p>
          )}

          {error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={scan}
              disabled={loading || !canScan}
              className="inline-flex min-w-[160px] items-center justify-center gap-2 rounded-xl bg-[#16a34a] px-5 py-3 text-sm font-semibold text-white shadow-md transition duration-200 hover:bg-green-700 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && (
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" aria-hidden>
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
              )}
              {loading ? "Scanning…" : "Scan for plagiarism"}
            </button>
            <button
              type="button"
              onClick={trySample}
              className="rounded-xl border border-gray-300 bg-white px-5 py-3 text-sm font-medium text-gray-800 shadow-sm transition duration-200 hover:border-gray-400 hover:bg-gray-50"
            >
              Try sample text
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 shadow-sm transition duration-200 hover:border-gray-300 hover:bg-gray-50"
              title="Clear text and reset results"
            >
              <span aria-hidden className="text-base leading-none">
                ↺
              </span>
              Clear
            </button>
          </div>
        </section>

        <section
          className={`rounded-2xl bg-white p-6 shadow-lg transition duration-300 hover:shadow-xl ${!scanned ? "ring-1 ring-gray-100" : ""}`}
          aria-busy={!scanned}
        >
          <h2 className="text-lg font-semibold text-gray-900">Plagiarism Checker Results</h2>
          <p className="mt-1 text-sm text-gray-500"></p>

          {!scanned && (
            <p
              className="mt-4 rounded-xl border border-amber-100 bg-amber-50/80 px-4 py-3 text-sm text-amber-950"
              role="status"
            >
              Run a scan to enable results: plagiarism score, behavior stats, AI sentence highlights, and matched sources.
            </p>
          )}

          <div
            className={`mt-6 space-y-4 animate-fade-in transition-opacity duration-200 ${!scanned ? "pointer-events-none select-none opacity-50" : ""}`}
            aria-hidden={!scanned}
          >
            <div className="rounded-xl bg-gradient-to-br from-gray-50 to-white p-5 ring-1 ring-gray-100 transition hover:ring-emerald-100">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Plagiarism (combined)</p>
              <p
                className={`mt-1 text-4xl font-bold tabular-nums ${
                  !scanned ? "text-gray-400" : scoreColor(result.plagiarism_score)
                }`}
              >
                {!scanned ? "0%" : result.plagiarism_score != null ? `${result.plagiarism_score}%` : "—"}
              </p>
              {scanned && result.composite_plagiarism_score != null && (
                <p className="mt-2 text-sm text-gray-600">
                  Composite (0.7 semantic + 0.3 behavior):{" "}
                  <span className={`font-semibold tabular-nums ${scoreColor(result.composite_plagiarism_score)}`}>
                    {result.composite_plagiarism_score}%
                  </span>
                </p>
              )}
              {scanned && result.semantic_similarity_pct != null && (
                <p className="mt-1 text-xs text-gray-500">
                  Semantic max similarity: <span className="tabular-nums">{result.semantic_similarity_pct}%</span>
                </p>
              )}
              {scanned && (
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  disabled={downloading || !result.sentence_segments?.length}
                  className="bg-blue-500 text-white px-4 py-2 rounded mt-3 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {downloading ? "Generating…" : "Download Report"}
                </button>
              )}
            </div>

            {result.metrics && (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-4 py-3 text-sm text-gray-800 transition hover:bg-emerald-50/70">
                <p className="font-medium text-gray-700">Behavior (sent with request)</p>
                <p className="mt-1">
                  Typing speed: <span className="font-semibold tabular-nums">{typingSpeed}</span> words/sec
                </p>
                <p>
                  Paste size: <span className="font-semibold tabular-nums">{pasteSize}</span> words
                </p>
              </div>
            )}

            <AIDetectionSummary
              aiPct={result.ai_detection_summary.ai}
              mixedPct={result.ai_detection_summary.mixed}
              humanPct={result.ai_detection_summary.human}
            />

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">AI Sentences</h3>
                <span className="text-xs text-gray-500">Hover spans for labels</span>
              </div>
              <TextHighlighter segments={result.sentence_segments} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["Grammar", result.grammar],
                ["Spelling", result.spelling],
                ["Punctuation", result.punctuation],
                ["Readability", result.readability],
                ["Word Choice", result.word_choice],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-gray-100 bg-gray-50/80 px-4 py-3 transition duration-200 hover:border-emerald-100 hover:bg-emerald-50/30"
                >
                  <p className="text-xs font-medium text-gray-500">{label}</p>
                  <p className="mt-0.5 text-sm font-semibold text-gray-900">{value || "—"}</p>
                </div>
              ))}
              <div className="rounded-xl border border-gray-100 bg-gray-50/80 px-4 py-3 sm:col-span-2">
                <p className="text-xs font-medium text-gray-500">AI detection (summary)</p>
                <p className="mt-0.5 text-sm font-semibold text-gray-900">{result.ai_detection || "—"}</p>
              </div>
            </div>

            <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-4 transition hover:border-emerald-100">
              <h3 className="text-sm font-semibold text-gray-900">Matched Sources</h3>
              <div className="mt-3 space-y-4">
                {result.sources.length === 0 && (
                  <p className="text-sm text-gray-500">Run a scan to load live web matches.</p>
                )}
                {result.sources.map((s, i) => (
                  <div key={`${s.url}-${i}`} className="rounded-lg border border-gray-100 bg-white/90 p-3 transition hover:shadow-sm">
                    <a
                      href={s.url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`text-sm font-semibold hover:underline ${labelColor(typeof s.similarity === "number" ? s.similarity : Number(s.similarity || 0))}`}
                    >
                      {s.title || "Untitled"}
                    </a>
                    <p className="mt-1 break-all text-xs text-gray-600">{s.url || ""}</p>
                    <span
                      className={`mt-2 inline-block text-sm font-medium tabular-nums ${labelColor(
                        typeof s.similarity === "number" ? s.similarity : Number(s.similarity || 0)
                      )}`}
                    >
                      {typeof s.similarity === "number" ? `${s.similarity}%` : `${s.similarity || 0}%`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
    <Toast message={toast} onClose={() => setToast(null)} />
    </>
  );
}
