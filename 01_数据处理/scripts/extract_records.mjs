import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_VERSION = "phase1-coordinate-extract-v1";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const defaultPdfPath = path.join(projectRoot, "《通用规范汉字笔顺规范》.pdf");
const pdfPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultPdfPath;
const intermediateDir = path.join(projectRoot, "01_数据处理", "intermediate");
const auditDir = path.join(projectRoot, "01_数据处理", "audit");

const PAGE_RANGE = {
  start: 1,
  end: Number.POSITIVE_INFINITY,
};

const COLUMN_SPECS = [
  {
    name: "left",
    charX: [45, 84],
    countX: [45, 86],
    strokeX: [84, 190],
    seqX: [185, 216],
    ucsX: [220, 262],
  },
  {
    name: "right",
    charX: [260, 304],
    countX: [260, 302],
    strokeX: [300, 407],
    seqX: [400, 437],
    ucsX: [438, 478],
  },
];

function installPdfJsPolyfills() {
  globalThis.DOMMatrix = class DOMMatrix {
    constructor() {
      this.a = 1;
      this.b = 0;
      this.c = 0;
      this.d = 1;
      this.e = 0;
      this.f = 0;
    }
    multiply() {
      return this;
    }
    translate() {
      return this;
    }
    scale() {
      return this;
    }
    rotate() {
      return this;
    }
    inverse() {
      return this;
    }
    transformPoint(point) {
      return point;
    }
  };
  globalThis.ImageData = class ImageData {};
  globalThis.Path2D = class Path2D {};
}

function findPdfJsEntry() {
  const candidates = [];

  if (process.env.PDFJS_DIST_ROOT) {
    candidates.push(
      path.join(process.env.PDFJS_DIST_ROOT, "legacy", "build", "pdf.mjs"),
    );
  }

  const nodeRoot = path.resolve(path.dirname(process.execPath), "..");
  candidates.push(
    path.join(nodeRoot, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.mjs"),
    path.join(nodeRoot, "node_modules", "pdfjs-dist", "build", "pdf.mjs"),
  );

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(`Cannot find pdfjs-dist entry. Checked: ${candidates.join(", ")}`);
}

function inRange(value, [min, max]) {
  return value >= min && value <= max;
}

function isHanSingle(str) {
  const chars = Array.from(str.trim());
  return chars.length === 1 && /\p{Script=Han}/u.test(chars[0]);
}

function isSingleGlyph(str) {
  const chars = Array.from(str.trim());
  return chars.length === 1 && !/^\d$/.test(chars[0]);
}

function isStrokeDigit(str) {
  return /^[1-5]$/.test(str.trim());
}

function parseStrokeCount(str) {
  const match = /^([1-9]\d?)\s*画$/.exec(str.trim());
  return match ? Number(match[1]) : null;
}

function isTableSeq(str) {
  return /^\d{4}$/.test(str.trim());
}

function isUcs(str) {
  return /^[0-9A-F]{5}$/i.test(str.trim());
}

function expectedUcsForChar(char) {
  return char.codePointAt(0).toString(16).toUpperCase().padStart(5, "0");
}

function charFromUcs(ucs) {
  if (!isUcs(ucs)) {
    return "";
  }
  return String.fromCodePoint(Number.parseInt(ucs, 16));
}

function toPositionedItems(textContent) {
  return textContent.items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      str: item.str.trim(),
      x: Number(item.transform[4].toFixed(3)),
      y: Number(item.transform[5].toFixed(3)),
      width: Number(item.width.toFixed(3)),
    }));
}

function sortReadingOrder(items) {
  return [...items].sort((a, b) => b.y - a.y || a.x - b.x);
}

function nearestItem(items, predicate, maxDistance = Number.POSITIVE_INFINITY) {
  let best = null;
  for (const item of items) {
    if (!predicate(item)) {
      continue;
    }
    const distance = Math.abs(item.dy ?? 0) + Math.abs(item.dx ?? 0);
    if (!best || distance < best.distance) {
      best = { item, distance };
    }
  }
  return best && best.distance <= maxDistance ? best.item : null;
}

function findRecordItem(items, spec, anchor, kind) {
  const countY = anchor.countItem.y;
  const candidates = [];

  for (const item of items) {
    if (kind === "char") {
      if (!inRange(item.x, spec.charX) || !isSingleGlyph(item.str)) {
        continue;
      }
      if (item.y < countY + 1 || item.y > countY + 38) {
        continue;
      }
    }

    if (kind === "seq") {
      if (!inRange(item.x, spec.seqX) || !isTableSeq(item.str)) {
        continue;
      }
      if (item.y < countY - 3 || item.y > countY + 24) {
        continue;
      }
    }

    if (kind === "ucs") {
      if (!inRange(item.x, spec.ucsX) || !isUcs(item.str)) {
        continue;
      }
      if (item.y < countY - 3 || item.y > countY + 24) {
        continue;
      }
    }

    candidates.push({
      ...item,
      dx: item.x - anchor.countItem.x,
      dy: item.y - countY,
    });
  }

  return nearestItem(candidates, () => true);
}

function buildAnchorsForColumn(items, spec) {
  return items
    .filter((item) => inRange(item.x, spec.countX))
    .map((item) => ({
      countItem: item,
      strokes: parseStrokeCount(item.str),
    }))
    .filter((anchor) => anchor.strokes !== null)
    .filter((anchor) => anchor.countItem.y < 650)
    .sort((a, b) => b.countItem.y - a.countItem.y);
}

function collectStrokeDigits(items, spec, anchor, anchorIndex, anchors) {
  const previous = anchors[anchorIndex - 1];
  const next = anchors[anchorIndex + 1];
  const top = previous
    ? (previous.countItem.y + anchor.countItem.y) / 2
    : Number.POSITIVE_INFINITY;
  const bottom = next
    ? (anchor.countItem.y + next.countItem.y) / 2
    : Number.NEGATIVE_INFINITY;

  const digits = items
    .filter((item) => inRange(item.x, spec.strokeX))
    .filter((item) => isStrokeDigit(item.str))
    .filter((item) => item.y < top && item.y > bottom)
    .sort((a, b) => b.y - a.y || a.x - b.x);

  return {
    digits,
    boundary: { top, bottom },
  };
}

function parsePage(pageNumber, items) {
  const pageRecords = [];
  const pageWarnings = [];
  const sortedItems = sortReadingOrder(items);

  for (const spec of COLUMN_SPECS) {
    const anchors = buildAnchorsForColumn(sortedItems, spec);

    for (let index = 0; index < anchors.length; index += 1) {
      const anchor = anchors[index];
      const rawCharItem = findRecordItem(sortedItems, spec, anchor, "char");
      const seqItem = findRecordItem(sortedItems, spec, anchor, "seq");
      const ucsItem = findRecordItem(sortedItems, spec, anchor, "ucs");
      const { digits, boundary } = collectStrokeDigits(sortedItems, spec, anchor, index, anchors);

      if (!rawCharItem && !seqItem && !ucsItem && digits.length === 0) {
        continue;
      }

      const warnings = [];
      if (!seqItem) warnings.push("missing_table_seq");
      if (!ucsItem) warnings.push("missing_ucs");
      if (digits.length !== anchor.strokes) {
        warnings.push(`stroke_order_length_${digits.length}_expected_${anchor.strokes}`);
      }

      const rawChar = rawCharItem?.str ?? "";
      const ucs = ucsItem?.str.toUpperCase() ?? "";
      let char = isHanSingle(rawChar) ? rawChar : "";

      if (!char && ucs) {
        char = charFromUcs(ucs);
        warnings.push("char_from_ucs_fallback");
        if (rawChar) {
          warnings.push(`raw_char_not_han_U+${expectedUcsForChar(rawChar)}`);
        } else {
          warnings.push("missing_pdf_char_item");
        }
      }

      if (!char) {
        warnings.push("missing_char");
      }

      if (char && ucs && expectedUcsForChar(char) !== ucs) {
        warnings.push(`ucs_mismatch_expected_${expectedUcsForChar(char)}`);
      }

      const record = {
        char,
        raw_pdf_char: rawChar,
        strokes: anchor.strokes,
        stroke_order: digits.map((item) => item.str).join(""),
        stroke_order_digits: digits.map((item) => Number(item.str)),
        table_seq: seqItem?.str ?? "",
        ucs,
        source_page: pageNumber,
        column: spec.name,
        confidence: warnings.length === 0 ? "high" : "review",
        warnings,
        coordinates: {
          char: rawCharItem ? { x: rawCharItem.x, y: rawCharItem.y } : null,
          count: { x: anchor.countItem.x, y: anchor.countItem.y },
          table_seq: seqItem ? { x: seqItem.x, y: seqItem.y } : null,
          ucs: ucsItem ? { x: ucsItem.x, y: ucsItem.y } : null,
          stroke_boundary: {
            top: Number.isFinite(boundary.top) ? Number(boundary.top.toFixed(3)) : null,
            bottom: Number.isFinite(boundary.bottom) ? Number(boundary.bottom.toFixed(3)) : null,
          },
        },
      };

      pageRecords.push(record);
      if (warnings.length > 0) {
        pageWarnings.push({
          page: pageNumber,
          column: spec.name,
          char,
          table_seq: record.table_seq,
          ucs,
          warnings,
        });
      }
    }
  }

  pageRecords.sort((a, b) => {
    const seqA = Number(a.table_seq || "999999");
    const seqB = Number(b.table_seq || "999999");
    return seqA - seqB || a.source_page - b.source_page;
  });

  return {
    records: pageRecords,
    warnings: pageWarnings,
    itemCount: sortedItems.length,
  };
}

function summarizeRecords(records, warnings, pageSummaries, stats, pdfJsEntry, pageRange) {
  const byChar = new Map();
  const duplicateChars = [];
  const conflictChars = [];

  for (const record of records) {
    if (!record.char) {
      continue;
    }
    const existing = byChar.get(record.char);
    if (!existing) {
      byChar.set(record.char, record);
      continue;
    }

    duplicateChars.push(record.char);
    if (
      existing.strokes !== record.strokes ||
      existing.stroke_order !== record.stroke_order ||
      existing.ucs !== record.ucs
    ) {
      conflictChars.push(record.char);
    }
  }

  const confidenceCounts = records.reduce((acc, record) => {
    acc[record.confidence] = (acc[record.confidence] || 0) + 1;
    return acc;
  }, {});

  return {
    script_version: SCRIPT_VERSION,
    generated_at: new Date().toISOString(),
    source_file: path.basename(pdfPath),
    source_path: pdfPath,
    source_size_bytes: stats.size,
    source_modified_at: stats.mtime.toISOString(),
    pdfjs_entry: pdfJsEntry,
    page_range: pageRange,
    total_records: records.length,
    unique_chars: byChar.size,
    duplicate_chars: [...new Set(duplicateChars)].sort(),
    conflict_chars: [...new Set(conflictChars)].sort(),
    confidence_counts: confidenceCounts,
    warning_count: warnings.length,
    pages_with_records: pageSummaries.filter((page) => page.records > 0).length,
    page_summaries: pageSummaries,
  };
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function writeExtractionLog(filePath, summary, sampleRecords, warnings) {
  const warningPreview = warnings.slice(0, 30);
  const lines = [
    "# Phase 1 数据抽取日志",
    "",
    "## 1. 运行信息",
    "",
    `- 脚本版本：\`${summary.script_version}\``,
    `- 生成时间：\`${summary.generated_at}\``,
    `- 源文件：\`${summary.source_file}\``,
    `- 源文件大小：\`${summary.source_size_bytes}\` bytes`,
    `- pdf.js 入口：\`${summary.pdfjs_entry}\``,
    "",
    "## 2. 抽取结果概览",
    "",
    `- 抽取记录数：\`${summary.total_records}\``,
    `- 唯一字符数：\`${summary.unique_chars}\``,
    `- 有记录页数：\`${summary.pages_with_records}\``,
    `- warning 数量：\`${summary.warning_count}\``,
    `- 置信度分布：\`${JSON.stringify(summary.confidence_counts)}\``,
    "",
    "## 3. 样例字符",
    "",
    "| 字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 | 置信度 |",
    "| --- | ---: | --- | --- | --- | ---: | --- |",
    ...sampleRecords.map((record) =>
      record
        ? `| ${record.char} | ${record.strokes} | ${record.stroke_order} | ${record.table_seq} | ${record.ucs} | ${record.source_page} | ${record.confidence} |`
        : "| 未找到 |  |  |  |  |  |  |",
    ),
    "",
    "## 4. Warning 预览",
    "",
  ];

  if (warningPreview.length === 0) {
    lines.push("无。");
  } else {
    lines.push("| 页码 | 栏 | 字符 | 字表序号 | UCS | warning |");
    lines.push("| ---: | --- | --- | --- | --- | --- |");
    for (const warning of warningPreview) {
      lines.push(
        `| ${warning.page} | ${warning.column} | ${warning.char || ""} | ${warning.table_seq || ""} | ${warning.ucs || ""} | ${warning.warnings.join("; ")} |`,
      );
    }
    if (warnings.length > warningPreview.length) {
      lines.push("");
      lines.push(`仅展示前 ${warningPreview.length} 条；完整 warning 见 \`intermediate/stroke_records.raw.json\`。`);
    }
  }

  lines.push("");
  lines.push("## 5. 阶段边界");
  lines.push("");
  lines.push("- 本阶段产物是结构化中间数据，不是最终运行时知识库。");
  lines.push("- Phase 2 需要继续处理 warning、做重复/冲突校验，并生成 `strokes.audit.json`、`strokes.min.json` 和 `metadata.json`。");

  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function writeAnomalyReport(filePath, records) {
  const reviewRecords = records.filter((record) => record.warnings.length > 0);
  const lines = [
    "# Phase 1 抽取异常记录",
    "",
    "## 1. 说明",
    "",
    "本文件记录 Phase 1 坐标级抽取中需要复核的记录。所有记录仍来自同一份 PDF；若使用 UCS 兜底，UCS 也来自 PDF 表格字段。",
    "",
    "## 2. 异常概览",
    "",
    `- 异常记录数：\`${reviewRecords.length}\``,
    "",
  ];

  if (reviewRecords.length === 0) {
    lines.push("无异常记录。");
  } else {
    lines.push("| 字符 | PDF 原始字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 | 栏 | warning |");
    lines.push("| --- | --- | ---: | --- | --- | --- | ---: | --- | --- |");
    for (const record of reviewRecords) {
      lines.push(
        `| ${record.char} | ${record.raw_pdf_char || ""} | ${record.strokes} | ${record.stroke_order} | ${record.table_seq} | ${record.ucs} | ${record.source_page} | ${record.column} | ${record.warnings.join("; ")} |`,
      );
    }
  }

  lines.push("");
  lines.push("## 3. 处理建议");
  lines.push("");
  lines.push("- Phase 2 标准化时保留这些记录，但继续标记为 `review`，直到完成 PDF 原页人工复核。");
  lines.push("- 不使用外部字典修正；如需确认字符，只回看 PDF 中的 UCS 字段和对应原页。");

  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

async function main() {
  installPdfJsPolyfills();

  if (!fs.existsSync(pdfPath)) {
    throw new Error(`PDF not found: ${pdfPath}`);
  }

  fs.mkdirSync(intermediateDir, { recursive: true });
  fs.mkdirSync(auditDir, { recursive: true });

  const stats = fs.statSync(pdfPath);
  const pdfJsEntry = findPdfJsEntry();
  const pdfjs = await import(pathToFileURL(pdfJsEntry).href);
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({
    data,
    password: "",
    disableWorker: true,
  }).promise;

  const records = [];
  const warnings = [];
  const pageSummaries = [];
  const lastPage = Math.min(doc.numPages, PAGE_RANGE.end);

  for (let pageNumber = PAGE_RANGE.start; pageNumber <= lastPage; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const items = toPositionedItems(textContent);
    const parsed = parsePage(pageNumber, items);

    records.push(...parsed.records);
    warnings.push(...parsed.warnings);
    pageSummaries.push({
      page: pageNumber,
      items: parsed.itemCount,
      records: parsed.records.length,
      warnings: parsed.warnings.length,
    });
  }

  records.sort((a, b) => {
    const seqA = Number(a.table_seq || "999999");
    const seqB = Number(b.table_seq || "999999");
    return seqA - seqB || a.source_page - b.source_page;
  });

  const summary = summarizeRecords(
    records,
    warnings,
    pageSummaries,
    stats,
    pdfJsEntry,
    { start: PAGE_RANGE.start, end: lastPage },
  );
  const payload = {
    metadata: summary,
    records,
    warnings,
  };

  const rawPath = path.join(intermediateDir, "stroke_records.raw.json");
  const summaryPath = path.join(intermediateDir, "extraction_summary.json");
  const logPath = path.join(auditDir, "extraction_log.md");
  const anomalyPath = path.join(auditDir, "extraction_anomalies.md");

  writeJson(rawPath, payload);
  writeJson(summaryPath, summary);

  const sampleChars = ["唐", "乐", "扬"];
  const sampleRecords = sampleChars.map((char) => records.find((record) => record.char === char));
  writeExtractionLog(logPath, summary, sampleRecords, warnings);
  writeAnomalyReport(anomalyPath, records);

  console.log(`script_version=${SCRIPT_VERSION}`);
  console.log(`source=${pdfPath}`);
  console.log(`pages=${doc.numPages}`);
  console.log(`records=${summary.total_records}`);
  console.log(`unique_chars=${summary.unique_chars}`);
  console.log(`warnings=${summary.warning_count}`);
  console.log(`confidence_counts=${JSON.stringify(summary.confidence_counts)}`);
  console.log(`raw_output=${rawPath}`);
  console.log(`summary_output=${summaryPath}`);
  console.log(`log_output=${logPath}`);
  console.log(`anomaly_output=${anomalyPath}`);
}

main().catch((error) => {
  console.error(`extract_error=${error.name}: ${error.message}`);
  process.exitCode = 1;
});
