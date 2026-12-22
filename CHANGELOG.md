# 更新记录

## [v1.3](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.3)

- 新增「单曲查询」，可在首页选择文件，或复用已导入的本地存档。按谱面展示达成率、评级、DX 分、通关状态与 Rating，包括未进入 B50 的成绩。
- 单曲查询、批量编辑和榜单筛选支持离线别名，覆盖 1,177 首歌曲的 3,801 条别名。支持原名、编号、大小写和全半角搜索。
- 将编辑入口移到单曲成绩下方。「编辑本曲」只列出选中的曲目版本，「批量编辑」支持跨曲筛选。另存后查询页更新为副本，原存档不变。

## [v1.2](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.2)

- 新增本地成绩编辑。按曲名、编号、难度、定数区间或游玩状态筛选，可逐张修改或跨页全选。支持达成率、DX 分、DX 满分比例及最低通关状态。
- 可预览差异和跳过原因、撤销修改、另存副本。超过谱面上限的 DX 分会跳过。
- 合并时达成率与通关状态分别保留最高。水鱼成绩满 80% 通关，低于 80% 未通关。修复旧合并档中误显示的 F，保留原有 FC、FC+、AP、AP+。
- 修正 v4 存档中低于 1.01% 的达成率显示。

## v1.1.1 本地修复版

- 修复部分新增成绩在游戏选曲界面仍显示为 0 的问题。合并正达成率时，缺少连击标记的记录至少标为「已玩」，已有较高标记会保留。
- 新增离线「修复旧合并档」。无需重新导入水鱼成绩，只为有分数且状态为 0 的普通谱面补标记，预览后另存副本。分数、判定和游玩次数保持不变。

## [v1.1](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.1) · 2026-12-20

- 新增水鱼只读导入。首次验证 Import-Token 后保存在当前 Windows 用户的凭据管理器中，支持重新绑定、解绑和离线导入 JSON 或 CSV。
- 同一谱面取更高达成率，本地没有成绩的已安装谱面可补入水鱼成绩。预览中可逐项核对变化并查看合并后的 B50。
- 支持另存新存档或备份后写回电脑上的 `cache`。原文件在预览后发生变化时会停止写入。
- 从本版起仅发布 Windows x64 版。

[原始发布说明及下载](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.1) · [当时的使用说明](https://github.com/Crops29/AstroDX-B50/blob/v1.1/README.md)

## [v1.0](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.0) · 2026-12-19

Windows x64 单文件版。下载下方 EXE 即可运行，也可以选择 ZIP 解压后使用。两者包含相同的程序。

- 从 AstroDX 本地 cache 或成绩 JSON 导入，支持 B50、AP50、FC50、FC+50 和定数范围。
- AP 与 AP+ 单曲 Rating 各加 1 分，支持五列 PNG 导出。
- 首个标签只显示 B50。加载时显示像素风动图和实时进度，曲绘全部就绪后才显示榜单。

独立窗口需要 Microsoft Edge WebView2。程序未进行数字签名，可用 SHA256SUMS-1.0.txt 核对下载文件。

[原始发布说明及下载](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.0) · [当时的使用说明](https://github.com/Crops29/AstroDX-B50/blob/v1.0/README.md)
