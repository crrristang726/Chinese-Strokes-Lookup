import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const defaultPdfPath = path.join(projectRoot, "《通用规范汉字笔顺规范》.pdf");
const pdfPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultPdfPath;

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

function hasBytes(buffer, marker) {
  return buffer.includes(Buffer.from(marker, "latin1"));
}

function shortText(items, limit = 240) {
  return items
    .map((item) => item.str)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function toPositionedItems(textContent) {
  return textContent.items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      str: item.str,
      x: Math.round(item.transform[4]),
      y: Math.round(item.transform[5]),
      width: Math.round(item.width),
    }));
}

function printPositionItems(items, label, limit = 16) {
  console.log(label);
  for (const item of items.slice(0, limit)) {
    console.log(`  y=${item.y} x=${item.x} w=${item.width} str=${item.str}`);
  }
}

async function loadPdf(pdfjs, data) {
  return pdfjs.getDocument({
    data,
    password: "",
    disableWorker: true,
  }).promise;
}

async function pageSummary(doc, pageNumber) {
  const page = await doc.getPage(pageNumber);
  const textContent = await page.getTextContent();
  const positioned = toPositionedItems(textContent);
  const sorted = [...positioned].sort((a, b) => b.y - a.y || a.x - b.x);
  return {
    pageNumber,
    itemCount: textContent.items.length,
    positioned,
    sorted,
    sample: shortText(textContent.items, 500),
  };
}

async function findFirstPagesForTargets(doc, targets) {
  const found = new Map();

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const joined = shortText(textContent.items, 100000);

    for (const target of targets) {
      if (found.has(target) || !joined.includes(target)) {
        continue;
      }
      const index = joined.indexOf(target);
      found.set(target, {
        pageNumber,
        snippet: joined.slice(Math.max(0, index - 80), index + 160),
      });
    }

    if (targets.every((target) => found.has(target))) {
      break;
    }
  }

  return found;
}

async function printTangCoordinateContext(doc) {
  const pageNumber = 226;
  const page = await doc.getPage(pageNumber);
  const textContent = await page.getTextContent();
  const items = toPositionedItems(textContent).sort((a, b) => b.y - a.y || a.x - b.x);
  const hit = items.find((item) => item.str === "唐");

  console.log(`sample_char_coordinate_context 唐 page=${pageNumber}`);
  if (!hit) {
    console.log("  not found");
    return;
  }

  console.log(`  hit y=${hit.y} x=${hit.x} w=${hit.width} str=${hit.str}`);
  const context = items.filter((item) => Math.abs(item.y - hit.y) <= 25);
  printPositionItems(context, "  nearby_items", 24);
}

async function main() {
  installPdfJsPolyfills();

  if (!fs.existsSync(pdfPath)) {
    throw new Error(`PDF not found: ${pdfPath}`);
  }

  const stats = fs.statSync(pdfPath);
  const raw = fs.readFileSync(pdfPath);
  const pdfJsEntry = findPdfJsEntry();
  const pdfjs = await import(pathToFileURL(pdfJsEntry).href);
  const doc = await loadPdf(pdfjs, new Uint8Array(raw));

  console.log("phase=0 source_probe");
  console.log(`pdf_path=${pdfPath}`);
  console.log(`pdf_size_bytes=${stats.size}`);
  console.log(`pdf_last_modified=${stats.mtime.toISOString()}`);
  console.log(`pdfjs_entry=${pdfJsEntry}`);
  console.log(`encrypted_marker=${hasBytes(raw, "/Encrypt")}`);
  console.log(`aesv2_marker=${hasBytes(raw, "/CFM/AESV2")}`);
  console.log(`standard_filter_marker=${hasBytes(raw, "/Filter/Standard")}`);
  console.log(`length_128_marker=${hasBytes(raw, "/Length 128")}`);
  console.log(`pages=${doc.numPages}`);

  const page1 = await pageSummary(doc, 1);
  console.log(`page_1_items=${page1.itemCount}`);
  console.log(`page_1_sample=${page1.sample}`);

  const page20 = await pageSummary(doc, 20);
  console.log(`page_20_items=${page20.itemCount}`);
  console.log(`page_20_sample=${page20.sample}`);
  printPositionItems(page20.sorted.slice(10), "page_20_coordinate_sample", 18);

  const page100 = await pageSummary(doc, 100);
  console.log(`page_100_items=${page100.itemCount}`);
  console.log(`page_100_sample=${page100.sample}`);
  printPositionItems(page100.sorted.slice(10), "page_100_coordinate_sample", 24);

  const targets = ["乐", "扬", "唐"];
  const found = await findFirstPagesForTargets(doc, targets);
  console.log("sample_char_pages");
  for (const target of targets) {
    const result = found.get(target);
    if (!result) {
      console.log(`  ${target}: not_found`);
      continue;
    }
    console.log(`  ${target}: page=${result.pageNumber} snippet=${result.snippet}`);
  }

  await printTangCoordinateContext(doc);
  console.log("pdfjs_text_extraction=success");
}

main().catch((error) => {
  console.error(`probe_error=${error.name}: ${error.message}`);
  process.exitCode = 1;
});
