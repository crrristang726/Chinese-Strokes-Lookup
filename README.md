# Chinese Strokes Lookup / 中文笔画检索工具

一个本地离线可用的中文字符笔画数查询工具。用户可以输入一个或多个中文字符，工具会查询每个字符的笔画数，并按笔画数从低到高排序；同时也支持按中文字段计算总笔画数。

This is a lightweight offline web tool for looking up Chinese character stroke counts. Users can enter one or more Chinese characters, sort individual characters by stroke count from low to high, and calculate total stroke counts for Chinese text segments.

## 在线状态 / Hosting Status

当前版本不做网页托管。下载或克隆仓库后，直接打开本地文件即可使用。

This version is not hosted online. After downloading or cloning the repository, open the local HTML file directly.

## 快速使用 / Quick Start

中文：

1. 打开 `02_web_app/index.html`，或解压 `03_delivery/chinese-stroke-lookup-mvp.zip` 后打开包内的 `index.html`。
2. 在输入框中输入中文字符，例如：`你好吗？`
3. 查看单字笔画排序、字段总笔画、未收录提示和忽略字符统计。

English:

1. Open `02_web_app/index.html`, or unzip `03_delivery/chinese-stroke-lookup-mvp.zip` and open the included `index.html`.
2. Enter Chinese characters, for example: `你好吗？`
3. Review individual character sorting, segment totals, missing-character notices, and ignored-character statistics.

No server, installation, CDN, or network connection is required.

## 核心功能 / Features

- 查询单个中文字符的笔画数。
- 输入多个中文字符后，按笔画数从低到高排序。
- 同笔画字符保持原输入相对顺序。
- 支持重复字符展示，并提供去重显示开关。
- 计算连续中文字段的总笔画数，并按总笔画从低到高排序。
- 标记未收录中文字符。
- 忽略英文、数字、标点、空格、emoji 等非中文字符。
- 复制当前单字排序结果。
- 完全本地离线运行，不访问网络。

---

- Look up the stroke count of a single Chinese character.
- Sort multiple Chinese characters by stroke count from low to high.
- Preserve the original relative order for characters with the same stroke count.
- Preserve duplicate characters by default, with an optional dedupe toggle.
- Calculate total stroke counts for continuous Chinese text segments and sort those segment totals from low to high.
- Mark Chinese characters that are not included in the local knowledge base.
- Ignore non-Chinese input such as English letters, numbers, punctuation, spaces, and emoji.
- Copy the current individual-character result list.
- Run fully offline with no network requests.

## 数据来源 / Data Source

中文：

本项目的唯一规范来源是本地 PDF 文件《通用规范汉字笔顺规范》。项目通过本地脚本从 PDF 文本层和坐标信息中抽取、标准化并校验笔画数据，最终生成本地知识库。

出于文件体积和公开再分发风险考虑，原始 PDF 不提交到 GitHub 仓库。仓库中保留了数据处理脚本、审计记录、标准化结果和运行时最小数据文件，便于追溯数据生成过程。

English:

The sole normative source for this project is the local PDF document titled `通用规范汉字笔顺规范`. Local scripts extract, normalize, and validate stroke-count records from the PDF text layer and coordinate data, then generate a local knowledge base.

The original PDF is not committed to this public GitHub repository because of file size and redistribution concerns. The repository keeps the processing scripts, audit notes, normalized outputs, and runtime data files so the data pipeline remains traceable.

## 数据规模 / Dataset

- 标准化字符数 / Normalized characters: `8105`
- 高置信记录 / High-confidence records: `8103`
- 需复核记录 / Review records: `2`
- 运行时数据 / Runtime data: `02_web_app/data/strokes-data.js`

## 仓库结构 / Repository Structure

```text
00_项目启动/
  PRD_中文字笔画检索工具.md
  PROTOCOL_项目执行计划.md
  pdf/

01_数据处理/
  scripts/
  audit/
  intermediate/
  output/

02_web_app/
  index.html
  styles.css
  app.js
  data/strokes-data.js
  validate_mvp.mjs

03_delivery/
  chinese-stroke-lookup-mvp/
  chinese-stroke-lookup-mvp.zip
```

中文说明：

- `00_项目启动/`：产品 PRD、项目执行计划，以及对应 PDF 版本。
- `01_数据处理/`：源 PDF 探测、坐标抽取、标准化、校验脚本和审计文件。
- `02_web_app/`：可直接双击打开的本地网页 MVP。
- `03_delivery/`：可分发给朋友的离线使用包。

English notes:

- `00_项目启动/`: product PRD, execution protocol, and PDF versions.
- `01_数据处理/`: source probing, coordinate extraction, normalization, validation scripts, and audit files.
- `02_web_app/`: the local static web MVP.
- `03_delivery/`: the offline distributable package.

## 本地校验 / Local Validation

Run the MVP validation script:

```powershell
node 02_web_app/validate_mvp.mjs
```

Expected result:

```text
mvp_validation=pass
characters=8105
review_records=2
```

## 限制 / Limitations

- 不做繁简转换。
- 不使用外部字典补全。
- 未收录字符会显示为未收录，不猜测笔画数。
- 浏览器可能限制本地文件页面的剪贴板权限；这不影响查询和排序功能。
- 原始 PDF 未包含在公开仓库中。

---

- No Simplified-Traditional conversion.
- No external dictionary completion.
- Missing characters are marked as missing; stroke counts are not guessed.
- Some browsers may restrict clipboard access for local file pages; lookup and sorting still work.
- The original source PDF is not included in the public repository.

## 作者 / Author

Cris Tang / 唐乐扬
