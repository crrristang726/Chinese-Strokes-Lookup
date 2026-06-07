from pathlib import Path
import html
import re
import sys

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)


ROOT = Path(__file__).resolve().parent
FONT_DIR = Path(r"C:\Windows\Fonts")


def register_fonts():
    body_candidates = [
        FONT_DIR / "NotoSansSC-VF.ttf",
        FONT_DIR / "Deng.ttf",
        FONT_DIR / "simhei.ttf",
        FONT_DIR / "simsun.ttc",
    ]
    bold_candidates = [
        FONT_DIR / "simhei.ttf",
        FONT_DIR / "Dengb.ttf",
        FONT_DIR / "NotoSansSC-VF.ttf",
    ]

    def first_existing(paths):
        for path in paths:
            if path.exists():
                return path
        raise FileNotFoundError("No usable Chinese font found in C:\\Windows\\Fonts")

    body_font = first_existing(body_candidates)
    bold_font = first_existing(bold_candidates)

    pdfmetrics.registerFont(TTFont("CNBody", str(body_font)))
    pdfmetrics.registerFont(TTFont("CNBold", str(bold_font)))


def escape_inline(text):
    text = html.escape(text)
    text = re.sub(r"`([^`]+)`", r"<font name='Courier'>\1</font>", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", text)
    return text


def split_md_table(lines, index):
    rows = []
    while index < len(lines) and lines[index].strip().startswith("|"):
        line = lines[index].strip()
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        rows.append(cells)
        index += 1

    if len(rows) >= 2 and all(set(cell) <= {"-", ":", " "} for cell in rows[1]):
        rows.pop(1)

    return rows, index


def build_styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "TitleCN",
            parent=base["Title"],
            fontName="CNBold",
            fontSize=22,
            leading=30,
            alignment=TA_CENTER,
            spaceAfter=14,
        ),
        "h1": ParagraphStyle(
            "H1CN",
            parent=base["Heading1"],
            fontName="CNBold",
            fontSize=17,
            leading=24,
            spaceBefore=12,
            spaceAfter=8,
        ),
        "h2": ParagraphStyle(
            "H2CN",
            parent=base["Heading2"],
            fontName="CNBold",
            fontSize=14,
            leading=20,
            spaceBefore=10,
            spaceAfter=6,
        ),
        "body": ParagraphStyle(
            "BodyCN",
            parent=base["BodyText"],
            fontName="CNBody",
            fontSize=10.5,
            leading=16,
            spaceAfter=6,
            alignment=TA_LEFT,
        ),
        "bullet": ParagraphStyle(
            "BulletCN",
            parent=base["BodyText"],
            fontName="CNBody",
            fontSize=10.5,
            leading=16,
            leftIndent=14,
            firstLineIndent=-8,
            spaceAfter=4,
        ),
        "code": ParagraphStyle(
            "CodeCN",
            parent=base["Code"],
            fontName="Courier",
            fontSize=8.5,
            leading=11,
            backColor=colors.HexColor("#F4F4F4"),
            borderPadding=5,
            spaceBefore=4,
            spaceAfter=8,
        ),
        "table_cell": ParagraphStyle(
            "TableCellCN",
            parent=base["BodyText"],
            fontName="CNBody",
            fontSize=8.5,
            leading=12,
        ),
        "table_head": ParagraphStyle(
            "TableHeadCN",
            parent=base["BodyText"],
            fontName="CNBold",
            fontSize=8.5,
            leading=12,
        ),
    }


def markdown_to_story(md_text):
    styles = build_styles()
    story = []
    lines = md_text.splitlines()
    i = 0
    in_code = False
    code_lines = []

    while i < len(lines):
        raw = lines[i]
        line = raw.rstrip()

        if line.strip().startswith("```"):
            if in_code:
                code_text = html.escape("\n".join(code_lines)).replace("\n", "<br/>")
                story.append(Paragraph(code_text or " ", styles["code"]))
                code_lines = []
                in_code = False
            else:
                in_code = True
                code_lines = []
            i += 1
            continue

        if in_code:
            code_lines.append(raw)
            i += 1
            continue

        stripped = line.strip()
        if not stripped:
            story.append(Spacer(1, 3))
            i += 1
            continue

        if stripped.startswith("|"):
            rows, i = split_md_table(lines, i)
            if rows:
                data = []
                for r_idx, row in enumerate(rows):
                    style = styles["table_head"] if r_idx == 0 else styles["table_cell"]
                    data.append([Paragraph(escape_inline(cell), style) for cell in row])
                table = Table(data, repeatRows=1, hAlign="LEFT")
                table.setStyle(
                    TableStyle(
                        [
                            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EEEEEE")),
                            ("TEXTCOLOR", (0, 0), (-1, 0), colors.black),
                            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CCCCCC")),
                            ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("LEFTPADDING", (0, 0), (-1, -1), 5),
                            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                            ("TOPPADDING", (0, 0), (-1, -1), 4),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                        ]
                    )
                )
                story.append(table)
                story.append(Spacer(1, 8))
            continue

        if stripped.startswith("# "):
            story.append(Paragraph(escape_inline(stripped[2:].strip()), styles["title"]))
        elif stripped.startswith("## "):
            story.append(Paragraph(escape_inline(stripped[3:].strip()), styles["h1"]))
        elif stripped.startswith("### "):
            story.append(Paragraph(escape_inline(stripped[4:].strip()), styles["h2"]))
        elif re.match(r"^[-*]\s+", stripped):
            text = re.sub(r"^[-*]\s+", "", stripped)
            story.append(Paragraph("• " + escape_inline(text), styles["bullet"]))
        elif re.match(r"^\d+\.\s+", stripped):
            story.append(Paragraph(escape_inline(stripped), styles["bullet"]))
        else:
            story.append(Paragraph(escape_inline(stripped), styles["body"]))
        i += 1

    return story


def build_pdf(source, target):
    text = source.read_text(encoding="utf-8")
    story = markdown_to_story(text)
    doc = SimpleDocTemplate(
        str(target),
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=source.stem,
        author="Cris Tang",
    )
    doc.build(story)


def main():
    register_fonts()
    out_dir = ROOT / "pdf"
    out_dir.mkdir(exist_ok=True)
    sources = [
        ROOT / "PRD_中文字笔画检索工具.md",
        ROOT / "PROTOCOL_项目执行计划.md",
    ]
    for source in sources:
        target = out_dir / f"{source.stem}.pdf"
        build_pdf(source, target)
        print(target)


if __name__ == "__main__":
    sys.exit(main())
