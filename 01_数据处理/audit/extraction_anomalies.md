# Phase 1 抽取异常记录

## 1. 说明

本文件记录 Phase 1 坐标级抽取中需要复核的记录。所有记录仍来自同一份 PDF；若使用 UCS 兜底，UCS 也来自 PDF 表格字段。

## 2. 异常概览

- 异常记录数：`2`

| 字符 | PDF 原始字符 | 笔画数 | 笔顺序号 | 字表序号 | UCS | 页码 | 栏 | warning |
| --- | --- | ---: | --- | --- | --- | ---: | --- | --- |
| 㧐 |  | 7 | 1215454 | 3658 | 039D0 | 43 | left | char_from_ucs_fallback; raw_char_not_han_U+0E82A |
| 栲 |  | 10 | 1234121315 | 4447 | 06832 | 193 | right | char_from_ucs_fallback; missing_pdf_char_item |

## 3. 处理建议

- Phase 2 标准化时保留这些记录，但继续标记为 `review`，直到完成 PDF 原页人工复核。
- 不使用外部字典修正；如需确认字符，只回看 PDF 中的 UCS 字段和对应原页。
