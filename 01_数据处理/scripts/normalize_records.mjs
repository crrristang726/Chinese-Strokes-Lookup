import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_VERSION = "phase2-normalize-v1";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const inputPath = path.join(projectRoot, "01_数据处理", "intermediate", "stroke_records.raw.json");
const outputDir = path.join(projectRoot, "01_数据处理", "output");
const auditDir = path.join(projectRoot, "01_数据处理", "audit");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function codePointUcs(char) {
  return char.codePointAt(0).toString(16).toUpperCase().padStart(5, "0");
}

function sortByTableSeq(records) {
  return [...records].sort((a, b) => Number(a.table_seq) - Number(b.table_seq));
}

function summarizeCounts(records) {
  return records.reduce(
    (acc, record) => {
      acc.confidence[record.confidence] = (acc.confidence[record.confidence] || 0) + 1;
      acc.by_stroke_count[record.strokes] = (acc.by_stroke_count[record.strokes] || 0) + 1;
      return acc;
    },
    { confidence: {}, by_stroke_count: {} },
  );
}

function validateRecords(records) {
  const errors = [];
  const warnings = [];
  const seenChars = new Map();
  const seenUcs = new Map();
  const seenSeq = new Map();

  for (const record of records) {
    if (!record.char) {
      errors.push({ type: "missing_char", record });
      continue;
    }

    if (!Number.isInteger(record.strokes) || record.strokes <= 0) {
      errors.push({ type: "invalid_strokes", record });
    }

    if (!Array.isArray(record.stroke_order_digits) || record.stroke_order_digits.length !== record.strokes) {
      errors.push({ type: "stroke_order_length_mismatch", record });
    }

    if (!record.ucs || codePointUcs(record.char) !== record.ucs) {
      errors.push({ type: "ucs_mismatch", expected: codePointUcs(record.char), record });
    }

    if (!record.table_seq || !/^\d{4}$/.test(record.table_seq)) {
      errors.push({ type: "invalid_table_seq", record });
    }

    if (seenChars.has(record.char)) {
      errors.push({ type: "duplicate_char", first: seenChars.get(record.char), record });
    } else {
      seenChars.set(record.char, record);
    }

    if (seenUcs.has(record.ucs)) {
      errors.push({ type: "duplicate_ucs", first: seenUcs.get(record.ucs), record });
    } else {
      seenUcs.set(record.ucs, record);
    }

    if (seenSeq.has(record.table_seq)) {
      errors.push({ type: "duplicate_table_seq", first: seenSeq.get(record.table_seq), record });
    } else {
      seenSeq.set(record.table_seq, record);
    }

    if (record.confidence !== "high" || record.warnings?.length) {
      warnings.push(record);
    }
  }

  return {
    errors,
    warnings,
    unique_chars: seenChars.size,
    unique_ucs: seenUcs.size,
    unique_table_seq: seenSeq.size,
  };
}

function buildAuditRecords(records, sourceMetadata) {
  return sortByTableSeq(records).map((record) => ({
    char: record.char,
    strokes: record.strokes,
    stroke_order: record.stroke_order,
    stroke_order_digits: record.stroke_order_digits,
    table_seq: record.table_seq,
    ucs: record.ucs,
    source_file: sourceMetadata.source_file,
    source_page: record.source_page,
    column: record.column,
    confidence: record.confidence,
    warnings: record.warnings || [],
    raw_pdf_char: record.raw_pdf_char || "",
    coordinates: record.coordinates,
  }));
}

function buildMinRecords(records) {
  const min = {};
  for (const record of sortByTableSeq(records)) {
    min[record.char] = record.strokes;
  }
  return min;
}

function buildMetadata(rawMetadata, records, validation, counts) {
  const reviewRecords = validation.warnings.map((record) => ({
    char: record.char,
    raw_pdf_char: record.raw_pdf_char || "",
    strokes: record.strokes,
    table_seq: record.table_seq,
    ucs: record.ucs,
    source_page: record.source_page,
    confidence: record.confidence,
    warnings: record.warnings || [],
  }));

  return {
    phase: "Phase 2 - data normalization and knowledge base generation",
    script_version: SCRIPT_VERSION,
    generated_at: new Date().toISOString(),
    source: {
      file_name: rawMetadata.source_file,
      file_path: rawMetadata.source_path,
      file_size_bytes: rawMetadata.source_size_bytes,
      file_modified_at: rawMetadata.source_modified_at,
      rule: "Only the local PDF is used as the source of truth.",
    },
    upstream: {
      extraction_script_version: rawMetadata.script_version,
      extraction_generated_at: rawMetadata.generated_at,
      pdfjs_entry: rawMetadata.pdfjs_entry,
      page_range: rawMetadata.page_range,
    },
    counts: {
      records: records.length,
      unique_chars: validation.unique_chars,
      unique_ucs: validation.unique_ucs,
      unique_table_seq: validation.unique_table_seq,
      confidence: counts.confidence,
      by_stroke_count: counts.by_stroke_count,
      validation_errors: validation.errors.length,
      review_records: validation.warnings.length,
    },
    output_files: {
      audit: "01_数据处理/output/strokes.audit.json",
      min: "01_数据处理/output/strokes.min.json",
      metadata: "01_数据处理/output/metadata.json",
      anomalies: "01_数据处理/audit/anomalies.md",
    },
    review_records: reviewRecords,
    phase_boundary: "This phase creates the normalized local knowledge base. Manual sample validation belongs to Phase 3.",
  };
}

function buildAuditPayload(metadata, auditRecords) {
  return {
    metadata,
    schema: {
      char: "Unicode character from PDF char item or PDF UCS fallback.",
      strokes: "Stroke count from the PDF table.",
      stroke_order: "Sequence of numeric stroke features from the PDF table.",
      stroke_order_digits: "Numeric array version of stroke_order.",
      table_seq: "《通用规范汉字表》 sequence number from the PDF table.",
      ucs: "UCS code from the PDF table.",
      confidence: "high or review.",
    },
    records: auditRecords,
  };
}

function writeAnomalies(filePath, metadata, validation) {
  const lines = [
    "# Phase 2 标准化异常清单",
    "",
    "## 1. 概览",
    "",
    `- 标准化记录数：\`${metadata.counts.records}\``,
    `- 唯一字符数：\`${metadata.counts.unique_chars}\``,
    `- 唯一 UCS 数：\`${metadata.counts.unique_ucs}\``,
    `- 唯一字表序号数：\`${metadata.counts.unique_table_seq}\``,
    `- 校验错误数：\`${metadata.counts.validation_errors}\``,
    `- 需复核记录数：\`${metadata.counts.review_records}\``,
    "",
    "## 2. 校验错误",
    "",
  ];

  if (validation.errors.length === 0) {
    lines.push("无阻塞性校验错误。");
  } else {
    lines.push("| 类型 | 字符 | 字表序号 | UCS | 页码 |");
    lines.push("| --- | --- | --- | --- | ---: |");
    for (const error of validation.errors) {
      const record = error.record || {};
      lines.push(`| ${error.type} | ${record.char || ""} | ${record.table_seq || ""} | ${record.ucs || ""} | ${record.source_page || ""} |`);
    }
  }

  lines.push("");
  lines.push("## 3. 需复核记录");
  lines.push("");

  if (validation.warnings.length === 0) {
    lines.push("无需复核记录。");
  } else {
    lines.push("| 字符 | PDF 原始字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 | warning |");
    lines.push("| --- | --- | ---: | --- | --- | --- | ---: | --- |");
    for (const record of validation.warnings) {
      lines.push(
        `| ${record.char} | ${record.raw_pdf_char || ""} | ${record.strokes} | ${record.stroke_order} | ${record.table_seq} | ${record.ucs} | ${record.source_page} | ${(record.warnings || []).join("; ")} |`,
      );
    }
  }

  lines.push("");
  lines.push("## 4. 处理原则");
  lines.push("");
  lines.push("- `strokes.min.json` 包含全部 8105 条记录，包含需复核记录。");
  lines.push("- 需复核记录没有使用外部来源；字符来自 PDF 的 UCS 字段兜底。");
  lines.push("- Phase 3 应对需复核记录和抽样记录进行人工对照 PDF 校验。");

  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function writeStandardizationLog(filePath, metadata) {
  const lines = [
    "# Phase 2 标准化日志",
    "",
    "## 1. 产物",
    "",
    "- `01_数据处理/output/strokes.audit.json`",
    "- `01_数据处理/output/strokes.min.json`",
    "- `01_数据处理/output/metadata.json`",
    "- `01_数据处理/audit/anomalies.md`",
    "",
    "## 2. 结果",
    "",
    `- 记录数：\`${metadata.counts.records}\``,
    `- 唯一字符数：\`${metadata.counts.unique_chars}\``,
    `- 唯一 UCS 数：\`${metadata.counts.unique_ucs}\``,
    `- 唯一字表序号数：\`${metadata.counts.unique_table_seq}\``,
    `- 校验错误数：\`${metadata.counts.validation_errors}\``,
    `- 需复核记录数：\`${metadata.counts.review_records}\``,
    `- 置信度分布：\`${JSON.stringify(metadata.counts.confidence)}\``,
    "",
    "## 3. 阶段边界",
    "",
    "本阶段完成知识库文件生成。人工抽样校验、边界样例校验和最终验收属于 Phase 3。",
  ];

  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function main() {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Missing Phase 1 input: ${inputPath}`);
  }

  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(auditDir, { recursive: true });

  const raw = readJson(inputPath);
  const records = sortByTableSeq(raw.records || []);
  const validation = validateRecords(records);
  const counts = summarizeCounts(records);
  const metadata = buildMetadata(raw.metadata || {}, records, validation, counts);
  const auditRecords = buildAuditRecords(records, raw.metadata || {});
  const minRecords = buildMinRecords(records);

  writeJson(path.join(outputDir, "strokes.audit.json"), buildAuditPayload(metadata, auditRecords));
  writeJson(path.join(outputDir, "strokes.min.json"), minRecords);
  writeJson(path.join(outputDir, "metadata.json"), metadata);
  writeAnomalies(path.join(auditDir, "anomalies.md"), metadata, validation);
  writeStandardizationLog(path.join(auditDir, "standardization_log.md"), metadata);

  console.log(`script_version=${SCRIPT_VERSION}`);
  console.log(`input=${inputPath}`);
  console.log(`records=${metadata.counts.records}`);
  console.log(`unique_chars=${metadata.counts.unique_chars}`);
  console.log(`unique_ucs=${metadata.counts.unique_ucs}`);
  console.log(`unique_table_seq=${metadata.counts.unique_table_seq}`);
  console.log(`validation_errors=${metadata.counts.validation_errors}`);
  console.log(`review_records=${metadata.counts.review_records}`);
  console.log(`output_dir=${outputDir}`);

  if (validation.errors.length > 0) {
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  console.error(`normalize_error=${error.name}: ${error.message}`);
  process.exitCode = 1;
}
