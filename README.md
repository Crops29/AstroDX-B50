# AstroDX B50 查分器

[下载 Windows x64 程序](https://github.com/Crops29/AstroDX-B50/releases/download/v1.1/AstroDX-B50-1.1.exe) · [下载 ZIP 和使用说明](https://github.com/Crops29/AstroDX-B50/releases/download/v1.1/AstroDX-B50-1.1-Windows-x64.zip) · [v1.1 更新说明](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.1) · [SHA-256 校验值](https://github.com/Crops29/AstroDX-B50/releases/download/v1.1/SHA256SUMS-1.1.txt)

在 Windows 上查看 AstroDX 成绩，按定数筛选谱面，导出五列 PNG 成绩图。下载 EXE 即可运行，或解压 ZIP 后运行同一个程序。程序使用 Microsoft Edge WebView2 运行时。

## 源码与版本历史

原创代码以 [MIT 许可证](LICENSE) 开源，允许修改、商用和再发布，请保留版权和许可声明。第三方素材、字体、依赖及曲库数据分别遵循原有许可和权利声明，详见[资源说明](BUILD.md#授权和资源)。

[下载源码 ZIP](https://github.com/Crops29/AstroDX-B50/archive/refs/heads/main.zip) · [构建与测试](BUILD.md) · [完整更新记录](CHANGELOG.md) · [v1.0 原始发布说明和下载](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.0)

源码从 `main` 分支获取。历史标签保留各版本发布时的仓库内容。首次编译需要从原始 v1.1 EXE 提取图片、字体和 WebView2 组件，可使用已下载的文件离线构建。

## v1.1 更新

- **新增水鱼成绩导入。** 水鱼端只读。程序仅读取账号的完整成绩，合并、另存和写回都在电脑上完成。本地高分不会传回水鱼。
- **首次绑定后免重复输入。** 验证成功后，Import-Token 保存在本机当前用户的 Windows 凭据管理器中。支持重新绑定和解绑。
- **同一谱面取更高达成率。** 预览会列出补入、提分、同分补充、保留及跳过的记录。可以先看合并后的 B50，再决定是否保存。
- **写回前自动备份。** 原文件在预览后发生变化时，程序会停止写入。备份位于原文件旁的 `ScoreBackups` 文件夹。
- 从此版本起仅发布 Windows x64 版。

## 怎样导入水鱼成绩

1. 把 AstroDX 的 `cache` 复制到电脑上的普通文件夹，保留一份原始备份。打开程序，点「合并水鱼成绩」并选择文件。
2. 首次点「用 Token 导入」，在 Windows 弹窗中填写本人在[水鱼查分器](https://www.diving-fish.com/maimaidx/prober/)「编辑个人资料」中取得的 Import-Token。使用 EasyMai 的玩家请先确认成绩已同步到相应水鱼账号。
3. 下次点「导入水鱼成绩」即可读取最新数据。也可点「选择文件」，使用完整成绩 JSON 或水鱼导出的 CSV。CSV 通常不含 FC 和 AP 标记。
4. 检查合并结果。建议先点「另存新 cache」并选一个空文件夹。需要修改电脑上的原文件时，先退出游戏，再选「备份并写回」并确认。
5. 若要恢复，退出游戏，复制相应时间的备份，把副本改名为 `cache` 放回原位置。恢复会撤回备份之后的改动。

### 合并规则

| 本地与水鱼的达成率 | 合并结果 |
| --- | --- |
| 本地更高 | 整条保留本地记录 |
| 水鱼更高 | 提高达成率，保留已有的更高 DX 分数和连击标记 |
| 两边相同 | 只补充更好的 DX 分数和连击标记 |
| 本地有谱面但没打过 | 补入水鱼成绩 |
| 没有对应谱面、匹配冲突或物量不符 | 跳过并显示原因 |

当前合并功能支持 AstroDX v4 结构的存档，按曲名、SD 或 DX、难度及可用的歌曲编号匹配。不推算判定明细、联机状态或游玩次数。游戏版本和曲包可能影响游戏内显示，首次使用请以副本验证。

## 查分与曲绘

只查本地成绩时，点「导入成绩」选择 `cache` 或成绩 JSON，无需绑定水鱼。也可以点「查看示例」预览。

支持 B50、AP50、FC50、FC+50 和定数范围。各榜从符合条件的谱面里按单曲 Rating 取前 50 张，新旧版本混排，同谱面只计一次。AP 和 AP+ 均在排序前加 1 分。

内置 46 张曲绘。缺图时默认向 DXRating 或落雪请求相应曲目编号的图片。可在「使用帮助」中的「曲绘设置」关闭自动获取，或按编号导入本地图片。曲绘齐全后显示榜单并支持图片导出。

## 隐私与声明

请勿公开 Import-Token 或将它贴到 Issue。共用 Windows 账号时，使用后请点「解绑」删除本机保存的凭据。解绑不改动水鱼账号或成绩。令牌的权限与更新方式见[水鱼 API 文档](https://maimai.diving-fish.com/manual/docs/developer/zh-api-document/)。

这是非官方同人工具，Windows 程序尚未数字签名。曲绘、姓名框和其他素材归各自权利人所有，详细来源和许可见程序内「素材与来源」。
