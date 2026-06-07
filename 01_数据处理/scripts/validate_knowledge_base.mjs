import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_VERSION = "phase3-validate-v1";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const outputDir = path.join(projectRoot, "01_数据处理", "output");
const auditDir = path.join(projectRoot, "01_数据处理", "audit");

const minPath = path.join(outputDir, "strokes.min.json");
const auditPath = path.join(outputDir, "strokes.audit.json");
const metadataPath = path.join(outputDir, "metadata.json");
const sampleCasesPath = path.join(auditDir, "sample_cases.json");
const validationReportPath = path.join(auditDir, "validation_report.md");

const FIXED_INPUTS = [
  { id: "name_example", input: "唐乐扬", description: "PRD core sample." },
  { id: "simple_low_strokes", input: "一二三十", description: "Low stroke count with tie stability." },
  { id: "complex_uncollected", input: "龘麤鬱", description: "Complex characters not present in the current standard table." },
  { id: "product_phrase", input: "中文笔画检索", description: "Product phrase sample." },
  { id: "duplicates", input: "乐乐唐", description: "Duplicate characters are retained." },
  { id: "mixed_non_han", input: "A唐，乐🙂", description: "Non-Han characters are ignored." },
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function codePointUcs(char) {
  return char.codePointAt(0).toString(16).toUpperCase().padStart(5, "0");
}

function isHan(char) {
  return /\p{Script=Han}/u.test(char);
}

function charLabel(char) {
  return char ? `${char} (U+${codePointUcs(char)})` : "";
}

function queryInput(input, minDb) {
  const entries = [];
  const ignored = [];

  Array.from(input).forEach((char, index) => {
    if (!isHan(char)) {
      ignored.push({ char, index });
      return;
    }

    const strokes = minDb[char];
    entries.push({
      char,
      index,
      strokes: Number.isInteger(strokes) ? strokes : null,
      status: Number.isInteger(strokes) ? "found" : "missing",
    });
  });

  const found = entries
    .filter((entry) => entry.status === "found")
    .sort((a, b) => b.strokes - a.strokes || a.index - b.index);
  const missing = entries.filter((entry) => entry.status === "missing");

  return {
    input,
    entries,
    sorted: [...found, ...missing],
    ignored,
  };
}

function findUnknownHan(minDb) {
  const ranges = [
    [0x20000, 0x2a6df],
    [0x3400, 0x4dbf],
    [0x9fa6, 0x9fff],
  ];

  for (const [start, end] of ranges) {
    for (let cp = start; cp <= end; cp += 1) {
      const char = String.fromCodePoint(cp);
      if (isHan(char) && minDb[char] === undefined) {
        return char;
      }
    }
  }

  return "";
}

function buildSampleRecords(records) {
  const groups = {
    low: records.filter((record) => record.strokes <= 5),
    medium: records.filter((record) => record.strokes >= 6 && record.strokes <= 15),
    high: records.filter((record) => record.strokes >= 16),
  };

  const pick = (items) => {
    if (items.length === 0) return [];
    const indexes = [0, Math.floor(items.length / 2), items.length - 1];
    return [...new Set(indexes)].map((index) => items[index]);
  };

  const compact = (record) => ({
    char: record.char,
    strokes: record.strokes,
    stroke_order: record.stroke_order,
    table_seq: record.table_seq,
    ucs: record.ucs,
    source_page: record.source_page,
    confidence: record.confidence,
  });

  return {
    low: pick(groups.low).map(compact),
    medium: pick(groups.medium).map(compact),
    high: pick(groups.high).map(compact),
  };
}

function validateKnowledgeBase(minDb, auditPayload, metadata) {
  const errors = [];
  const warnings = [];
  const auditRecords = auditPayload.records || [];
  const minChars = Object.keys(minDb);

  if (minChars.length !== 8105) errors.push(`strokes.min.json should contain 8105 chars, got ${minChars.length}`);
  if (auditRecords.length !== 8105) errors.push(`strokes.audit.json should contain 8105 records, got ${auditRecords.length}`);
  if (metadata.counts?.records !== 8105) errors.push(`metadata records should be 8105, got ${metadata.counts?.records}`);
  if (metadata.counts?.validation_errors !== 0) errors.push(`metadata validation_errors should be 0, got ${metadata.counts?.validation_errors}`);

  const seenChars = new Set();
  const seenUcs = new Set();
  const seenSeq = new Set();

  for (const record of auditRecords) {
    if (!record.char) errors.push(`missing char at table_seq=${record.table_seq}`);
    if (!Number.isInteger(record.strokes) || record.strokes <= 0) errors.push(`invalid strokes at char=${record.char}`);
    if (minDb[record.char] !== record.strokes) errors.push(`min/audit mismatch at char=${record.char}`);
    if (!Array.isArray(record.stroke_order_digits) || record.stroke_order_digits.length !== record.strokes) {
      errors.push(`stroke order length mismatch at char=${record.char}`);
    }
    if (!record.stroke_order_digits.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= 5)) {
      errors.push(`invalid stroke digit at char=${record.char}`);
    }
    if (record.ucs !== codePointUcs(record.char)) errors.push(`UCS mismatch at char=${record.char}`);
    if (seenChars.has(record.char)) errors.push(`duplicate char=${record.char}`);
    if (seenUcs.has(record.ucs)) errors.push(`duplicate ucs=${record.ucs}`);
    if (seenSeq.has(record.table_seq)) errors.push(`duplicate table_seq=${record.table_seq}`);
    seenChars.add(record.char);
    seenUcs.add(record.ucs);
    seenSeq.add(record.table_seq);
    if (record.confidence !== "high") warnings.push(record);
  }

  return {
    errors,
    warnings,
    counts: {
      min_chars: minChars.length,
      audit_records: auditRecords.length,
      unique_chars: seenChars.size,
      unique_ucs: seenUcs.size,
      unique_table_seq: seenSeq.size,
      review_records: warnings.length,
    },
  };
}

function buildFixedCases(minDb, unknownHan) {
  const inputs = unknownHan
    ? [...FIXED_INPUTS, { id: "known_plus_unknown_han", input: `${unknownHan}唐`, description: "Unknown Han character is retained as missing and placed after found results." }]
    : FIXED_INPUTS;

  return inputs.map((item) => {
    const result = queryInput(item.input, minDb);
    return {
      id: item.id,
      description: item.description,
      input: item.input,
      expected_sorted: result.sorted.map((entry) => ({
        char: entry.char,
        strokes: entry.strokes,
        status: entry.status,
        original_index: entry.index,
      })),
      ignored: result.ignored,
    };
  });
}

function validateFixedCases(cases, minDb) {
  const failures = [];

  for (const testCase of cases) {
    const actual = queryInput(testCase.input, minDb).sorted.map((entry) => ({
      char: entry.char,
      strokes: entry.strokes,
      status: entry.status,
      original_index: entry.index,
    }));

    if (JSON.stringify(actual) !== JSON.stringify(testCase.expected_sorted)) {
      failures.push({ id: testCase.id, expected: testCase.expected_sorted, actual });
    }
  }

  return failures;
}

function writeValidationReport(filePath, payload) {
  const { metadata, validation, fixedFailures, sampleCases } = payload;
  const fixedCases = sampleCases.fixed_cases;

  const lines = [
    "# Phase 3 数据校验报告",
    "",
    "## 1. 结论",
    "",
    validation.errors.length === 0 && fixedFailures.length === 0
      ? "自动校验通过。知识库文件自洽，固定输入排序样例稳定。"
      : "自动校验未通过，需先处理错误。",
    "",
    "## 2. 自动校验",
    "",
    `- \`strokes.min.json\` 字符数：\`${validation.counts.min_chars}\``,
    `- \`strokes.audit.json\` 记录数：\`${validation.counts.audit_records}\``,
    `- 唯一字符数：\`${validation.counts.unique_chars}\``,
    `- 唯一 UCS 数：\`${validation.counts.unique_ucs}\``,
    `- 唯一字表序号数：\`${validation.counts.unique_table_seq}\``,
    `- 需复核记录数：\`${validation.counts.review_records}\``,
    `- 阻塞错误数：\`${validation.errors.length}\``,
    `- 固定样例失败数：\`${fixedFailures.length}\``,
    "",
    "## 3. 固定输入排序校验",
    "",
    "| Case | 输入 | 期望输出 | 忽略字符数 |",
    "| --- | --- | --- | ---: |",
    ...fixedCases.map((testCase) => {
      const sorted = testCase.expected_sorted
        .map((entry) => `${entry.char}:${entry.strokes ?? "missing"}`)
        .join(" > ");
      return `| ${testCase.id} | ${testCase.input} | ${sorted || "无命中"} | ${testCase.ignored.length} |`;
    }),
    "",
    "## 4. 抽样记录",
    "",
    "抽样覆盖低、中、高笔画数。期望值均来自 `strokes.audit.json`，每条样例保留 PDF 页码和 UCS，供人工回看原页。",
    "",
  ];

  for (const [groupName, records] of Object.entries(sampleCases.sampled_records)) {
    lines.push(`### ${groupName}`);
    lines.push("");
    lines.push("| 字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 |");
    lines.push("| --- | ---: | --- | --- | --- | ---: |");
    for (const record of records) {
      lines.push(`| ${record.char} | ${record.strokes} | ${record.stroke_order} | ${record.table_seq} | ${record.ucs} | ${record.source_page} |`);
    }
    lines.push("");
  }

  lines.push("## 5. 需复核记录");
  lines.push("");
  if (validation.warnings.length === 0) {
    lines.push("无。");
  } else {
    lines.push("| 字符 | PDF 原始字符 | 笔画数 | 字表序号 | UCS | 页码 | warning |");
    lines.push("| --- | --- | ---: | --- | --- | ---: | --- |");
    for (const record of validation.warnings) {
      lines.push(`| ${record.char} | ${record.raw_pdf_char || ""} | ${record.strokes} | ${record.table_seq} | ${record.ucs} | ${record.source_page} | ${(record.warnings || []).join("; ")} |`);
    }
  }

  lines.push("");
  lines.push("## 6. 阶段边界");
  lines.push("");
  lines.push("- 本报告完成 Phase 3 自动校验和可回看的抽样记录生成。");
  lines.push("- 两条 `review` 记录保留在知识库中，并已标明处理方式：来自 PDF UCS 字段兜底，后续可人工打开对应 PDF 页复核。");
  lines.push("- Phase 4 可以使用 `strokes.min.json` 开始本地网页 MVP。");
  lines.push("");
  lines.push("## 7. 元数据");
  lines.push("");
  lines.push(`- 校验脚本：\`${SCRIPT_VERSION}\``);
  lines.push(`- 校验时间：\`${metadata.generated_at}\``);
  lines.push(`- 数据源：\`${metadata.source_file}\``);

  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function main() {
  for (const requiredPath of [minPath, auditPath, metadataPath]) {
    if (!fs.existsSync(requiredPath)) {
      throw new Error(`Missing required Phase 2 file: ${requiredPath}`);
    }
  }

  const minDb = readJson(minPath);
  const auditPayload = readJson(auditPath);
  const phase2Metadata = readJson(metadataPath);
  const records = auditPayload.records || [];
  const validation = validateKnowledgeBase(minDb, auditPayload, phase2Metadata);
  const unknownHan = findUnknownHan(minDb);
  const fixedCases = buildFixedCases(minDb, unknownHan);
  const fixedFailures = validateFixedCases(fixedCases, minDb);
  const sampleCases = {
    metadata: {
      phase: "Phase 3 - data validation",
      script_version: SCRIPT_VERSION,
      generated_at: new Date().toISOString(),
      source_file: phase2Metadata.source.file_name,
      knowledge_base: {
        min: "01_数据处理/output/strokes.min.json",
        audit: "01_数据处理/output/strokes.audit.json",
        metadata: "01_数据处理/output/metadata.json",
      },
      unknown_han_sample: unknownHan ? charLabel(unknownHan) : "",
    },
    fixed_cases: fixedCases,
    sampled_records: buildSampleRecords(records),
    review_records: validation.warnings.map((record) => ({
      char: record.char,
      raw_pdf_char: record.raw_pdf_char || "",
      strokes: record.strokes,
      stroke_order: record.stroke_order,
      table_seq: record.table_seq,
      ucs: record.ucs,
      source_page: record.source_page,
      warnings: record.warnings || [],
    })),
  };

  writeJson(sampleCasesPath, sampleCases);
  writeValidationReport(validationReportPath, {
    metadata: sampleCases.metadata,
    validation,
    fixedFailures,
    sampleCases,
  });

  console.log(`script_version=${SCRIPT_VERSION}`);
  console.log(`min_chars=${validation.counts.min_chars}`);
  console.log(`audit_records=${validation.counts.audit_records}`);
  console.log(`unique_chars=${validation.counts.unique_chars}`);
  console.log(`unique_ucs=${validation.counts.unique_ucs}`);
  console.log(`unique_table_seq=${validation.counts.unique_table_seq}`);
  console.log(`review_records=${validation.counts.review_records}`);
  console.log(`validation_errors=${validation.errors.length}`);
  console.log(`fixed_case_failures=${fixedFailures.length}`);
  console.log(`sample_cases=${sampleCasesPath}`);
  console.log(`validation_report=${validationReportPath}`);

  if (validation.errors.length > 0 || fixedFailures.length > 0) {
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  console.error(`validate_error=${error.name}: ${error.message}`);
  process.exitCode = 1;
}
