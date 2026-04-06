"""
PDF plagiarism reports using reportlab (sentence-level severity + sources).
"""

from __future__ import annotations

import datetime as _dt
import html
import io
import re
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

SEVERITY_HEX = {
    "green": "#16a34a",
    "yellow": "#eab308",
    "red": "#dc2626",
    "dark_red": "#7f1d1d",
}


def _severity_color(name: str) -> colors.Color:
    hx = SEVERITY_HEX.get((name or "").lower(), "#374151")
    return colors.HexColor(hx)


def build_plagiarism_pdf(
    title: str,
    sentences: list[dict[str, Any]],
    overall_score: float | None = None,
    composite_score: float | None = None,
) -> bytes:
    """Build a PDF bytes object from sentence-level analysis."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        rightMargin=0.75 * inch,
        leftMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
    )
    styles = getSampleStyleSheet()
    story: list[Any] = []

    title_style = ParagraphStyle(
        "TitleCustom",
        parent=styles["Title"],
        fontSize=18,
        spaceAfter=12,
        textColor=colors.HexColor("#111827"),
    )
    story.append(Paragraph(title or "Plagiarism Report", title_style))
    story.append(Spacer(1, 0.15 * inch))

    meta_bits: list[str] = []
    if overall_score is not None:
        meta_bits.append(f"Semantic plagiarism score: <b>{overall_score}%</b>")
    if composite_score is not None:
        meta_bits.append(f"Composite (0.7 semantic + 0.3 behavior): <b>{composite_score}%</b>")
    if meta_bits:
        story.append(Paragraph(" &nbsp;|&nbsp; ".join(meta_bits), styles["Normal"]))
        story.append(Spacer(1, 0.2 * inch))

    body = ParagraphStyle(
        "Body",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#1f2937"),
    )
    small = ParagraphStyle(
        "Small",
        parent=styles["Normal"],
        fontSize=8,
        leading=10,
        textColor=colors.HexColor("#6b7280"),
    )

    for idx, row in enumerate(sentences, start=1):
        sent = str(row.get("sentence") or row.get("text") or "").strip()
        if not sent:
            continue
        sim = row.get("similarity_score")
        sev = str(row.get("severity") or "green").lower()
        if sim is None and "label" in row:
            # legacy: no numeric score
            sim_str = "—"
        else:
            try:
                sim_str = f"{float(sim):.1f}%"
            except (TypeError, ValueError):
                sim_str = str(sim) if sim is not None else "—"

        hdr = ParagraphStyle(
            f"Hdr{idx}",
            parent=body,
            textColor=_severity_color(sev),
            fontName="Helvetica-Bold",
        )
        story.append(
            Paragraph(
                f'<font color="{SEVERITY_HEX.get(sev, "#374151")}">#{idx}</font> '
                f"&nbsp;Severity: <b>{sev}</b> &nbsp;|&nbsp; Similarity: <b>{sim_str}</b>",
                hdr,
            )
        )
        story.append(Paragraph(html.escape(sent), body))
        sources = row.get("matched_sources") or []
        if isinstance(sources, list) and sources:
            for s in sources[:10]:
                if not isinstance(s, dict):
                    continue
                url = str(s.get("url") or "").strip()
                mt = str(s.get("matched_text") or s.get("snippet") or "").strip()
                link_line = f'<a href="{url}" color="blue">{url or "source"}</a>' if url else "—"
                story.append(Paragraph(link_line, small))
                if mt:
                    preview = mt[:400] + ("…" if len(mt) > 400 else "")
                    story.append(Paragraph(html.escape(preview), small))
        story.append(Spacer(1, 0.12 * inch))

    if len(story) <= 4:
        story.append(Paragraph("No sentence data provided.", styles["Normal"]))

    doc.build(story)
    return buf.getvalue()


def _split_sentences(text: str) -> list[str]:
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not t:
        return []
    parts = re.split(r"(?<=[.!?])\s+", t)
    return [p.strip() for p in parts if p.strip()]


def _palette_severity_from_pct(pct: float) -> str:
    if pct < 30:
        return "green"
    if pct < 60:
        return "yellow"
    if pct < 80:
        return "red"
    return "dark_red"


def _safe_pct(x: Any) -> float:
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def build_ai_plagiarism_report_pdf(payload: dict[str, Any]) -> bytes:
    """
    Generate an academic-style "Plagiarism & AI Detection Report" PDF.

    This is additive and does not change existing scoring logic: it only formats data
    already computed by /api/check (sentences + sources + final scores).
    """
    input_text = str(payload.get("input_text") or "")
    ai_label = str(payload.get("ai_label") or "—")
    ai_probability = _safe_pct(payload.get("ai_probability"))
    final_score = _safe_pct(payload.get("final_score"))

    avg_similarity = _safe_pct(payload.get("avg_similarity"))
    max_similarity = _safe_pct(payload.get("max_similarity"))
    keyword_overlap = _safe_pct(payload.get("keyword_overlap"))

    similarity_results = payload.get("similarity_results")
    if not isinstance(similarity_results, list):
        similarity_results = []

    top_sources = payload.get("top_sources")
    if not isinstance(top_sources, list):
        top_sources = []

    sentences = _split_sentences(input_text)
    norm_map: dict[str, float] = {}
    for r in similarity_results:
        if not isinstance(r, dict):
            continue
        s = str(r.get("sentence") or r.get("text") or "").strip()
        if not s:
            continue
        norm = re.sub(r"\s+", " ", s).strip().lower()
        sim = r.get("similarity_score", None)
        if sim is None:
            sim = r.get("similarity", None)
        norm_map[norm] = _safe_pct(sim)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        rightMargin=0.75 * inch,
        leftMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title="Plagiarism & AI Detection Report",
        author="Plagiarism Detection System",
    )
    styles = getSampleStyleSheet()
    story: list[Any] = []

    title_style = ParagraphStyle(
        "TitleCustom",
        parent=styles["Title"],
        fontSize=18,
        spaceAfter=10,
        textColor=colors.HexColor("#111827"),
    )
    story.append(Paragraph("Plagiarism &amp; AI Detection Report", title_style))

    meta_style = ParagraphStyle(
        "Meta",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#111827"),
    )
    subtle = ParagraphStyle(
        "Subtle",
        parent=styles["Normal"],
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#6b7280"),
    )

    now = _dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    words = len(re.findall(r"\b\w+\b", input_text))
    story.append(Paragraph(f"We predict this text is: <b>{html.escape(ai_label)}</b>", meta_style))
    story.append(Paragraph(f"AI Probability: <b>{ai_probability:.1f}%</b>", meta_style))
    story.append(Paragraph(f"Plagiarism Score: <b>{final_score:.1f}%</b>", meta_style))
    story.append(Paragraph(f"Generated on: <b>{now}</b>", meta_style))
    story.append(
        Paragraph(
            f"User Input Summary: Input length <b>{len(input_text)}</b> characters &nbsp;|&nbsp; Words <b>{words}</b>",
            subtle,
        )
    )
    story.append(Spacer(1, 0.2 * inch))

    # Optional numeric details (kept small to stay ATS/academic)
    details = [
        ["Metric", "Value"],
        ["Average similarity", f"{avg_similarity:.1f}%"],
        ["Max similarity", f"{max_similarity:.1f}%"],
        ["Keyword overlap", f"{keyword_overlap:.3f}"],
    ]
    t = Table(details, colWidths=[2.0 * inch, 4.5 * inch])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#111827")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#e5e7eb")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#fafafa")]),
            ]
        )
    )
    story.append(t)
    story.append(Spacer(1, 0.25 * inch))

    body = ParagraphStyle(
        "Body",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#111827"),
    )

    story.append(Paragraph("Highlighted Content", ParagraphStyle("H2", parent=styles["Heading2"], spaceAfter=6)))
    for sent in sentences:
        norm = re.sub(r"\s+", " ", sent).strip().lower()
        sim_pct = norm_map.get(norm, 0.0)
        sev = _palette_severity_from_pct(sim_pct)
        hx = SEVERITY_HEX.get(sev, "#111827")

        content = html.escape(sent)
        if sim_pct > 60:
            content = f"<b>{content}</b>"
        if sim_pct > 80:
            content = f"<u>{content}</u>"

        story.append(Paragraph(f'<font color="{hx}">{content}</font>', body))
        story.append(Spacer(1, 0.08 * inch))

    story.append(Spacer(1, 0.2 * inch))
    story.append(Paragraph("Matched Sources (Top 10)", ParagraphStyle("H2b", parent=styles["Heading2"], spaceAfter=6)))

    normalized_sources: list[dict[str, Any]] = []
    for s in top_sources:
        if not isinstance(s, dict):
            continue
        url = str(s.get("url") or "").strip()
        if not url:
            continue
        score = _safe_pct(s.get("score"))
        normalized_sources.append({"url": url, "score": score})
    normalized_sources.sort(key=lambda x: x["score"], reverse=True)
    normalized_sources = normalized_sources[:10]

    if not normalized_sources:
        story.append(Paragraph("No matched sources provided.", subtle))
    else:
        for s in normalized_sources:
            url = s["url"]
            score = float(s["score"])
            sev = _palette_severity_from_pct(score)
            hx = SEVERITY_HEX.get(sev, "#111827")
            safe_url = html.escape(url)
            story.append(
                Paragraph(
                    f'<font color="{hx}"><a href="{safe_url}">{safe_url}</a> ({score:.1f}%)</font>',
                    ParagraphStyle("Link", parent=subtle, textColor=colors.HexColor(hx)),
                )
            )

    doc.build(story)
    return buf.getvalue()


def build_simple_table_pdf(rows: list[list[str]]) -> bytes:
    """Optional helper: tabular export."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter)
    t = Table(rows, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#111827")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    doc.build([t])
    return buf.getvalue()
