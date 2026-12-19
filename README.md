# AstroDX B50 查分器

[下载 Windows x64 版](https://github.com/Crops29/AstroDX-B50/releases/download/v1.0/AstroDX-B50-1.0.exe) · [下载 ZIP](https://github.com/Crops29/AstroDX-B50/releases/download/v1.0/AstroDX-B50-1.0-Windows-x64.zip) · [版本说明](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.0)

在 Windows 上查看 AstroDX 的本地成绩，按谱面定数查询，或导出五列 PNG 成绩图。

## 使用方法

1. 下载 EXE，或解压 ZIP 后运行程序。独立窗口使用 Microsoft Edge WebView2，启动失败时可尝试内置的浏览器版。
2. 点击「导入成绩」，选择自己的 `cache` 文件或成绩 JSON。也可以点「查看示例」预览。
3. 选择 B50、AP50、FC50、FC+50 或定数范围。点击「保存图片」导出当前榜单。

## 排名与曲绘

各榜从全部符合条件的成绩里按单曲 Rating 取前 50 张，同一谱面只计一次。新旧版本混排。AP 和 AP+ 均加 1 分，在排序前计算。

程序内置 46 张曲绘，缺图时默认向 DXRating 或落雪请求对应曲目编号的图片。可在「使用帮助」里的「曲绘设置」关闭自动获取。缺图时可重试或按编号选择本地图片，全部加载完成后才能查看和导出。

成绩文件在本机处理。请勿在公开 Issue 中上传个人成绩文件或其他隐私信息。

## 声明

这是非官方同人工具。曲绘、姓名框和其他素材归各自权利人所有。详细来源和许可见程序内「素材与来源」。当前版本提供 Windows x64 程序下载，尚未进行数字签名。
