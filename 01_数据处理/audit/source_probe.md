# Phase 0 源文件探测报告

## 1. 探测目标

本报告记录《通用规范汉字笔顺规范》.pdf 的源文件状态、可读取性、解析工具链、文本层情况和后续数据抽取路线。当前阶段只做源文件探测，不生成知识库，不开发网页。

## 2. 源文件信息

- 源文件：`C:\Users\CrrrisTang\Desktop\中文笔画检索\《通用规范汉字笔顺规范》.pdf`
- 文件大小：`51,412,684` bytes
- 文件修改时间：`2026-05-29 14:23:13`
- 当前项目内唯一规范来源：是
- 数据原则：后续笔画数只允许从该 PDF 派生，不使用在线字典、第三方字库或模型猜测补全。

## 3. 本地工具链探测

### 3.1 外部 PDF 命令行工具

当前 PATH 未发现以下工具：

- `pdftotext`
- `qpdf`
- `mutool`

因此 Phase 0 不依赖系统级 PDF 命令行工具。

### 3.2 Python 工具链

Codex bundled Python 可用，且包含 `pypdf`，但缺少 `cryptography`：

```text
pypdf: true
cryptography: false
fitz / pymupdf: false
pdfplumber: false
pytesseract: false
PIL: true
```

使用 `pypdf` 读取该 PDF 时的结论：

- `is_encrypted = true`
- `decrypt('') = 1`
- 读取页数失败
- 抽取第一页文本失败
- 失败原因：`DependencyError: cryptography>=3.1 is required for AES algorithm`

判断：该 PDF 可用空密码解锁权限层，但内容对象流使用 AES 加密；当前 Python 环境缺少 AES 解密依赖，所以 `pypdf` 不是首选路线。

### 3.3 Node 工具链

Codex bundled Node 可用，并包含以下相关包：

- `pdfjs-dist`
- `pdf-lib`
- `sharp`
- `tesseract.js`

实际探测采用：

- Node executable：`C:\Users\CrrrisTang\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe`
- pdf.js entry：`pdfjs-dist/legacy/build/pdf.mjs`

由于 pdf.js 的 Node legacy build 在当前环境导入时需要浏览器对象，探测脚本提供最小 polyfill：

- `DOMMatrix`
- `ImageData`
- `Path2D`

这些 polyfill 只用于初始化 pdf.js 文本抽取，不用于渲染页面或图像。

运行 `probe_pdf.mjs` 时，pdf.js 会输出若干字体或 canvas 相关 warning，例如 `Cannot load "@napi-rs/canvas"`、`loadFont - translateFont failed`。这些 warning 与渲染能力有关；当前 Phase 0 只使用文本层抽取，脚本退出码为 `0`，且最终输出 `pdfjs_text_extraction=success`，因此判断为非阻塞。

## 4. PDF 结构结论

原始 PDF 字节中可见以下结构标记：

```text
/CFM/AESV2
/Filter/Standard
/Length 128
/V 4
/R 4
/Encrypt 5284 0 R
```

结论：

- 文件是加密 PDF。
- 加密算法为 AESV2，128-bit。
- 空密码可以打开，但需要解析库支持 AES 解密。
- 当前最佳路线不是补 OCR，而是使用可成功读取文本层的 pdf.js。

## 5. 文本层探测结果

使用 pdf.js 加载 PDF 成功：

```text
pages = 581
page 1 text extraction = success
```

第一页样本文本可抽取：

```text
语言文字规范 GF 0023-2020 通用规范汉字笔顺规范 Stroke Orders of The Commonly Used Standard Chinese Characters
```

正文页也存在文本层，例如第 20 页可读取到：

```text
申 5 画 2 5 1 1 2 0240 07533
叮 5 画 2 5 1 1 2 0241 053EE
电 5 画 2 5 1 1 5 0242 07535
```

## 6. 关键风险：自然文本顺序不可直接用于解析

部分页面的 `getTextContent()` 自然顺序并不等同于表格阅读顺序。

例如第 100 页会先输出大量笔顺数字，再输出汉字列、字表序号和 UCS。该现象说明：

- 不能用简单正则从整页字符串中抽取全量记录。
- Phase 1 必须使用 text item 的坐标信息。
- 解析时应按页面栏位、x/y 坐标和邻近行关系重建表格记录。

第 100 页坐标样例：

```text
y=606 x=91  str=4
y=606 x=105 str=1
y=606 x=119 str=3
y=603 x=61  str=疙
y=599 x=200 str=1214
y=599 x=231 str=07599
```

上述 items 属于同一条左栏记录，需要通过坐标邻近关系合并。

## 7. 样例字符定位

为验证后续产品样例可覆盖，已用文本层定位 `唐乐扬` 三个字符。

| 字符 | PDF 页码 | 探测结论 |
| --- | ---: | --- |
| 乐 | 22 | 自然文本中可见 `乐 5 画 ... 0287 04E50` |
| 扬 | 27 | 自然文本中可见 `扬 6 画 ... 0368 0626C` |
| 唐 | 226 | 需要坐标解析；同一坐标邻近记录显示 `唐` 与 `10 画`、`2037`、`05510` 同属一条记录 |

第 226 页 `唐` 的坐标邻近样例：

```text
y=188 x=306 str=4
y=188 x=320 str=1
y=188 x=335 str=3
y=188 x=349 str=5
y=188 x=363 str=1
y=188 x=377 str=1
y=188 x=392 str=2
y=186 x=277 str=唐
y=182 x=415 str=2037
y=182 x=447 str=05510
y=172 x=274 str=10 画
```

推断：`唐` 的笔画数为 `10`，但 Phase 1 应通过坐标解析规则批量确认，而不是在 Phase 0 手写数据。

## 8. Phase 1 路线

Phase 1 锁定路线：`pdf.js 坐标解析`。

具体原则：

- 不安装新依赖。
- 不走 OCR，除非后续发现文本层存在大面积缺失。
- 使用 `getTextContent()` 读取每页 text item。
- 保存每个 item 的 `str`、`x`、`y`、`width`。
- 按页面左右栏和坐标邻近关系重建记录。
- 输出审计版 JSON 与运行时最小 JSON。

## 9. Phase 0 出口判断

Phase 0 已满足项目 protocol 中的出口要求：

- 已确认源文件存在且是当前唯一规范来源。
- 已确认 PDF 加密结构和 `pypdf` 失败原因。
- 已确认 pdf.js 能读取页数和文本层。
- 已确认正文表格文本层可抽取。
- 已识别自然文本顺序风险。
- 已确定 Phase 1 的数据抽取路线。

下一步进入 Phase 1：数据抽取。首要任务是实现坐标级结构化抽取脚本，并生成可审计的中间数据。
