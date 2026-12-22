# 从源码构建 Windows 版

适用于 64 位 Windows 10 / 11。需要 Python 3.10 或更新版本、Windows PowerShell 5.1 和 .NET Framework 4.8 的 C# 编译器。运行程序时还需要 Microsoft Edge WebView2 Runtime。

## 编译

在仓库根目录打开 PowerShell，运行以下命令。

```powershell
python build.py
```

首次构建会从本项目的 [v1.1 Release](https://github.com/Crops29/AstroDX-B50/releases/tag/v1.1) 下载原始 EXE，验证固定的 SHA-256，然后通过 .NET 仅反射加载读取资源，不启动该程序。构建工具只复用图片、字体和 Microsoft WebView2 组件。所有应用逻辑、界面模板和样式均从当前源码构建。资源逐一核对 `data/resources.json`，缓存在 `.resources/`。

下载中断后可再次执行构建命令。构建脚本会尝试从上次的位置继续下载，若服务器不支持分段请求则重新下载。若已有原始 v1.1 EXE，可以离线构建。

```powershell
python build.py --resources-from "D:\Downloads\AstroDX-B50-1.1.exe"
```

请将路径换成本地 v1.1 文件的位置。资源齐全时，不再下载文件。重编译的程序及 ZIP 和校验值位于 `out/`。编译时间、编译器版本和压缩包中的许可证等可能导致构建产物的校验值与原发行版不同。

## 代码目录

| 路径 | 内容 |
| --- | --- |
| `desktop/Program.cs` | Windows 入口、内嵌 WebView2 窗口和图片导出 |
| `desktop/Desktop.cs` | 文件选择、合并预览通信、原档检查、备份和写回 |
| `desktop/FishApi.cs` | 固定的水鱼个人成绩 GET 请求 |
| `desktop/FishBinding.cs` | 本机绑定、验证和解绑 |
| `ui/index.html`、`ui/style.css`、`ui/app.js` | Windows 内嵌界面，模板由构建脚本展开 |
| `ui/scores.js`、`ui/poster.js`、`ui/profile.js` | 计分、成绩图及玩家名片 |
| `ui/merge.js`、`ui/Editor.js`、`ui/WindowsUI.*` | cache 编辑、合并和修复引擎及电脑端操作界面 |
| `ui/search.js`、`ui/SongQuery.js`、`data/aliases.json` | 离线搜索、单曲详情与别名索引 |
| `test/` | 合成数据测试，不需要真实成绩或令牌 |

## 测试

执行 `python test/test_build.py` 可离线测试下载中断、服务器不支持断点续传和校验失败的处理。

Node.js 22 及以上版本可运行以下测试，无需安装 npm 依赖。

```powershell
node --test test/b50.test.cjs test/merge.test.cjs test/editor.test.cjs test/search.test.cjs
```

可选的 Windows 凭据测试使用模拟 HTTP 响应。它会创建随机命名的临时凭据、启动子进程验证跨进程读取，最后删除临时凭据。

```powershell
New-Item -ItemType Directory -Force -Path out | Out-Null
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /codepage:65001 /platform:x64 /define:BINDING_TEST /out:out\TestBinding.exe /reference:System.Web.Extensions.dll,System.Net.Http.dll desktop\FishApi.cs desktop\FishBinding.cs test\TestBinding.cs
if ($LASTEXITCODE -eq 0) { & .\out\TestBinding.exe }
```

## 授权和资源

构建默认使用仓库内的离线别名表。更新时保存落雪的[所有曲目](https://maimai.lxns.net/api/v0/maimai/song/list?all=true)与[曲目别名](https://maimai.lxns.net/api/v0/maimai/alias/list)，以及下方 DXRating 快照中的 `dxdata.json`。运行 `python tools/aliases.py lxns-all.json lxns-alias.json dxdata.json`。脚本按基础编号和标题合并，并保留同名曲目的消歧信息。

编辑器优先读取存档中的物量，再查 `data/catalog.json`。水鱼曲库未覆盖的部分曲目使用 `data/editor-notes.json`，该文件摘自下列 DXRating 快照的普通谱面编号、曲名和各难度总物量，仅供编辑器校验 DX 分。未知物量时跳过需要计算上限的修改。

本项目的原创代码以 MIT 许可证提供。以下第三方内容保留原有许可和权利声明，发布衍生版本时请单独核对所用资源。

- `ui/assets/fflate.js` 使用 [fflate 的 MIT 许可证](ui/assets/fflate-LICENSE.txt)。Exo 字体见 [字体许可](ui/assets/exo-LICENSE.txt)。
- [姓名框来源](ui/assets/plates/NOTICE.md)和[资源清单](ui/assets/plates/manifest.json)列出了图片出处。曲绘、姓名框、角色图及其他第三方素材归各自权利人所有。
- `ui/catalog.js` 来自 [DXRating 曲库](https://github.com/gekichumai/dxrating/tree/3f28768845adf6f886d8b25fd6c56f8cdad95ed3/packages/dxdata)。`data/catalog.json` 是[水鱼曲库](https://www.diving-fish.com/api/maimaidxprober/music_data)的曲名、编号和物量快照。版本数据来自[落雪](https://maimai.lxns.net/api/v0/maimai/song/list)。计分逻辑参考 [AstroDX-Link](https://github.com/TheBrafe/AstroDX-Link)。
- Microsoft WebView2 SDK 1.0.3405.78 的声明及程序内附许可见 [THIRD_PARTY.txt](THIRD_PARTY.txt)。
