# Phase 1 数据抽取日志

## 1. 运行信息

- 脚本版本：`phase1-coordinate-extract-v1`
- 生成时间：`2026-06-03T18:21:13.771Z`
- 源文件：`《通用规范汉字笔顺规范》.pdf`
- 源文件大小：`51412684` bytes
- pdf.js 入口：`C:\Users\CrrrisTang\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\pdfjs-dist\legacy\build\pdf.mjs`

## 2. 抽取结果概览

- 抽取记录数：`8105`
- 唯一字符数：`8105`
- 有记录页数：`573`
- warning 数量：`2`
- 置信度分布：`{"high":8103,"review":2}`

## 3. 样例字符

| 字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 | 置信度 |
| --- | ---: | --- | --- | --- | ---: | --- |
| 唐 | 10 | 4135112251 | 2037 | 05510 | 226 | high |
| 乐 | 5 | 35234 | 0287 | 04E50 | 22 | high |
| 扬 | 6 | 121533 | 0368 | 0626C | 27 | high |

## 4. Warning 预览

| 页码 | 栏 | 字符 | 字表序号 | UCS | warning |
| ---: | --- | --- | --- | --- | --- |
| 43 | left | 㧐 | 3658 | 039D0 | char_from_ucs_fallback; raw_char_not_han_U+0E82A |
| 193 | right | 栲 | 4447 | 06832 | char_from_ucs_fallback; missing_pdf_char_item |

## 5. 阶段边界

- 本阶段产物是结构化中间数据，不是最终运行时知识库。
- Phase 2 需要继续处理 warning、做重复/冲突校验，并生成 `strokes.audit.json`、`strokes.min.json` 和 `metadata.json`。
