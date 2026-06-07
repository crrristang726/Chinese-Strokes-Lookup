import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const htmlPath = path.join(__dirname, "index.html");
const appPath = path.join(__dirname, "app.js");
const cssPath = path.join(__dirname, "styles.css");
const dataPath = path.join(__dirname, "data", "strokes-data.js");

function loadData() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(dataPath, "utf8"), context);
  return {
    db: context.window.STROKE_DB,
    metadata: context.window.STROKE_METADATA,
  };
}

function isHan(char) {
  return /\p{Script=Han}/u.test(char);
}

function query(input, db, dedupe = false) {
  const entries = [];
  const ignored = [];
  const seen = new Set();
  const fields = [];
  let currentField = null;

  Array.from(input).forEach((char, index) => {
    if (!isHan(char)) {
      currentField = null;
      if (!/\s/u.test(char)) ignored.push({ char, index });
      return;
    }

    if (!currentField) {
      currentField = { text: "", chars: [], total: 0, missing: [] };
      fields.push(currentField);
    }

    const fieldStrokes = db[char];
    const fieldEntry = {
      char,
      index,
      strokes: Number.isInteger(fieldStrokes) ? fieldStrokes : null,
      status: Number.isInteger(fieldStrokes) ? "found" : "missing",
    };
    currentField.text += char;
    currentField.chars.push(fieldEntry);
    if (fieldEntry.status === "found") currentField.total += fieldEntry.strokes;
    else currentField.missing.push(fieldEntry);

    if (dedupe && seen.has(char)) return;
    seen.add(char);

    const strokes = db[char];
    entries.push({
      char,
      index,
      strokes: Number.isInteger(strokes) ? strokes : null,
      status: Number.isInteger(strokes) ? "found" : "missing",
    });
  });

  const found = entries
    .filter((entry) => entry.status === "found")
    .sort((a, b) => a.strokes - b.strokes || a.index - b.index);
  return {
    sorted: [...found, ...entries.filter((entry) => entry.status === "missing")],
    ignored,
    fields,
  };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function signature(result) {
  return result.sorted.map((entry) => `${entry.char}:${entry.strokes}`).join(">");
}

function fieldSignature(result) {
  return [...result.fields]
    .sort((a, b) => a.total - b.total)
    .map((field) => `${field.text}:${field.total}:${field.missing.map((entry) => entry.char).join("")}`)
    .join(">");
}

function main() {
  for (const filePath of [htmlPath, appPath, cssPath, dataPath]) {
    assert(fs.existsSync(filePath), `Missing file: ${filePath}`);
  }

  const html = fs.readFileSync(htmlPath, "utf8");
  const app = fs.readFileSync(appPath, "utf8");
  const { db, metadata } = loadData();

  assert(html.includes("./data/strokes-data.js"), "HTML must load embedded data script.");
  assert(html.includes("./app.js"), "HTML must load app script.");
  assert(!/https?:\/\//i.test(html), "HTML must not reference external network resources.");
  assert(!/fetch\s*\(/.test(app), "App must not fetch runtime JSON.");
  assert(Object.keys(db).length === 8105, "Stroke DB should contain 8105 characters.");
  assert(metadata.characterCount === 8105, "Metadata should report 8105 characters.");
  assert(metadata.reviewRecordCount === 2, "Metadata should report 2 review records.");

  const cases = [
    ["唐乐扬", "乐:5>扬:6>唐:10", false],
    ["一二三十", "一:1>二:2>十:2>三:3", false],
    ["中文笔画检索", "中:4>文:4>画:8>笔:10>索:10>检:11", false],
    ["龘麤鬱", "龘:null>麤:null>鬱:null", false],
    ["乐乐唐", "乐:5>乐:5>唐:10", false],
    ["乐乐唐", "乐:5>唐:10", true],
  ];

  for (const [input, expected, dedupe] of cases) {
    const actual = signature(query(input, db, dedupe));
    assert(actual === expected, `${input} expected ${expected}, got ${actual}`);
  }

  assert(query("A唐，乐🙂", db).ignored.length === 3, "Mixed input should ignore 3 non-Han characters.");
  assert(fieldSignature(query("葛瑶，唐乐扬", db)) === "唐乐扬:21:>葛瑶:26:", "Field totals should match name sample.");
  assert(fieldSignature(query("中文 笔画检索", db)) === "中文:8:>笔画检索:39:", "Field totals should split on whitespace.");
  assert(fieldSignature(query("龘麤，唐", db)) === "龘麤:0:龘麤>唐:10:", "Field totals should retain missing characters.");
  assert(fieldSignature(query("乐乐唐", db, true)) === "乐乐唐:20:", "Field totals should ignore dedupe toggle.");

  console.log("mvp_validation=pass");
  console.log(`characters=${Object.keys(db).length}`);
  console.log(`review_records=${metadata.reviewRecordCount}`);
}

try {
  main();
} catch (error) {
  console.error(`mvp_validation=fail ${error.message}`);
  process.exitCode = 1;
}
