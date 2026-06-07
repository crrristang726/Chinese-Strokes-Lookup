(function () {
  "use strict";

  const strokeDb = window.STROKE_DB || {};
  const metadata = window.STROKE_METADATA || {};

  const elements = {
    input: document.getElementById("queryInput"),
    dedupeToggle: document.getElementById("dedupeToggle"),
    copyButton: document.getElementById("copyButton"),
    clearButton: document.getElementById("clearButton"),
    resultBody: document.getElementById("resultBody"),
    hanCount: document.getElementById("hanCount"),
    foundCount: document.getElementById("foundCount"),
    missingCount: document.getElementById("missingCount"),
    ignoredCount: document.getElementById("ignoredCount"),
    missingList: document.getElementById("missingList"),
    ignoredList: document.getElementById("ignoredList"),
    fieldTotals: document.getElementById("fieldTotals"),
    sourceLine: document.getElementById("sourceLine"),
    countBadge: document.getElementById("countBadge"),
    reviewBadge: document.getElementById("reviewBadge"),
    resultHint: document.getElementById("resultHint"),
  };

  let currentResult = {
    sorted: [],
    ignored: [],
    skippedDuplicates: [],
    fields: [],
  };

  function isHan(char) {
    return /\p{Script=Han}/u.test(char);
  }

  function formatDate(value) {
    if (!value) return "未知日期";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function analyzeInput(input, dedupe) {
    const entries = [];
    const ignored = [];
    const skippedDuplicates = [];
    const seen = new Set();
    const fields = [];
    let currentField = null;

    Array.from(input).forEach((char, index) => {
      if (!isHan(char)) {
        currentField = null;
        if (!/\s/u.test(char)) {
          ignored.push({ char, index });
        }
        return;
      }

      if (!currentField) {
        currentField = {
          text: "",
          startIndex: index,
          chars: [],
          total: 0,
          missing: [],
        };
        fields.push(currentField);
      }

      const fieldStrokes = strokeDb[char];
      const fieldEntry = {
        char,
        index,
        strokes: Number.isInteger(fieldStrokes) ? fieldStrokes : null,
        status: Number.isInteger(fieldStrokes) ? "found" : "missing",
      };
      currentField.text += char;
      currentField.chars.push(fieldEntry);
      if (fieldEntry.status === "found") {
        currentField.total += fieldEntry.strokes;
      } else {
        currentField.missing.push(fieldEntry);
      }

      if (dedupe && seen.has(char)) {
        skippedDuplicates.push({ char, index });
        return;
      }
      seen.add(char);

      const strokes = strokeDb[char];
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
    const missing = entries.filter((entry) => entry.status === "missing");

    return {
      entries,
      sorted: [...found, ...missing],
      ignored,
      skippedDuplicates,
      found,
      missing,
      fields,
    };
  }

  function renderMetadata() {
    const characterCount = metadata.characterCount || Object.keys(strokeDb).length;
    const reviewCount = metadata.reviewRecordCount || 0;
    elements.sourceLine.textContent = `${metadata.sourceFile || "本地规范数据"} · 生成时间 ${formatDate(metadata.generatedAt)}`;
    elements.countBadge.textContent = `${characterCount} 字`;
    elements.reviewBadge.textContent = `${reviewCount} 条复核`;
  }

  function statusLabel(status) {
    return status === "found" ? "已命中" : "未收录";
  }

  function renderRows(result) {
    if (result.sorted.length === 0) {
      const message = result.ignored.length > 0 ? "未检测到中文字符。" : "请输入中文字符。";
      elements.resultBody.innerHTML = `<tr class="empty-row"><td colspan="5">${message}</td></tr>`;
      return;
    }

    elements.resultBody.innerHTML = result.sorted
      .map((entry, index) => {
        const statusClass = entry.status === "found" ? "status-found" : "status-missing";
        const strokeText = entry.strokes === null ? "未收录" : String(entry.strokes);
        return `
          <tr>
            <td>${index + 1}</td>
            <td class="char-cell">${entry.char}</td>
            <td>${strokeText}</td>
            <td><span class="status ${statusClass}">${statusLabel(entry.status)}</span></td>
            <td>${entry.index + 1}</td>
          </tr>
        `;
      })
      .join("");
  }

  function compactList(items) {
    if (items.length === 0) return "无";
    return items.map((item) => item.char).join(" ");
  }

  function renderSummary(result) {
    elements.hanCount.textContent = String(result.entries.length);
    elements.foundCount.textContent = String(result.found.length);
    elements.missingCount.textContent = String(result.missing.length);
    elements.ignoredCount.textContent = String(result.ignored.length);

    elements.missingList.textContent = compactList(result.missing);
    const ignoredText = compactList(result.ignored);
    const duplicateText = result.skippedDuplicates.length
      ? `；去重隐藏 ${result.skippedDuplicates.length} 个重复字：${compactList(result.skippedDuplicates)}`
      : "";
    elements.ignoredList.textContent = `${ignoredText}${duplicateText}`;

    const suffix = result.skippedDuplicates.length
      ? `；去重隐藏 ${result.skippedDuplicates.length} 个重复字。`
      : "";
    elements.resultHint.textContent = `已命中字按笔画数从低到高排列；未收录字在末尾${suffix}`;
  }

  function renderFieldTotals(result) {
    if (result.fields.length === 0) {
      elements.fieldTotals.innerHTML = '<div class="field-empty">请输入中文字段。</div>';
      return;
    }

    const sortedFields = [...result.fields].sort((a, b) => a.total - b.total || a.startIndex - b.startIndex);

    elements.fieldTotals.innerHTML = sortedFields
      .map((field, index) => {
        const hasMissing = field.missing.length > 0;
        const statusClass = hasMissing ? "status-missing" : "status-found";
        const statusText = hasMissing ? "含未收录" : "已完整计算";
        const missingText = hasMissing
          ? `未收录：${field.missing.map((entry) => entry.char).join(" ")}`
          : `包含 ${field.chars.length} 个字`;
        return `
          <article class="field-card">
            <div class="field-card-head">
              <div>
                <div class="summary-label">字段 ${index + 1}</div>
                <div class="field-text">${field.text}</div>
              </div>
              <div class="field-total">${field.total} 画</div>
            </div>
            <div class="field-meta">
              <span class="status ${statusClass}">${statusText}</span>
              <span>${missingText}</span>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function render() {
    const result = analyzeInput(elements.input.value, elements.dedupeToggle.checked);
    currentResult = result;
    renderRows(result);
    renderSummary(result);
    renderFieldTotals(result);
    elements.copyButton.disabled = result.sorted.length === 0;
  }

  function resultToText(result) {
    return result.sorted
      .map((entry) => `${entry.char} ${entry.strokes === null ? "未收录" : entry.strokes} ${statusLabel(entry.status)}`)
      .join("\n");
  }

  async function copyResult() {
    if (currentResult.sorted.length === 0) return;
    const text = resultToText(currentResult);

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.left = "-9999px";
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        document.body.removeChild(helper);
      }

      elements.copyButton.textContent = "已复制";
      elements.copyButton.classList.add("copy-feedback");
      window.setTimeout(() => {
        elements.copyButton.textContent = "复制结果";
        elements.copyButton.classList.remove("copy-feedback");
      }, 1200);
    } catch (error) {
      elements.copyButton.textContent = "复制失败";
      window.setTimeout(() => {
        elements.copyButton.textContent = "复制结果";
      }, 1200);
    }
  }

  function clearInput() {
    elements.input.value = "";
    elements.input.focus();
    render();
  }

  function bindEvents() {
    elements.input.addEventListener("input", render);
    elements.dedupeToggle.addEventListener("change", render);
    elements.copyButton.addEventListener("click", copyResult);
    elements.clearButton.addEventListener("click", clearInput);
  }

  renderMetadata();
  bindEvents();
  render();
}());
