# 发布 DeskCalendar

[项目首页](../README.md) · [发行说明](releases/v1.4.0.md) · [贡献指南](../CONTRIBUTING.md)

## 首次准备仓库

把源码目录中的文件放在 GitHub 仓库根目录。确认能直接看到 `README.md`、`LICENSE`、`package.json`、`.github/` 和 `.gitignore`。有现成仓库时，保留它的 Git 历史，检查同名文件的差异后再提交。

建议用 Git 或 GitHub Desktop 提交，避免网页拖拽遗漏以点开头的文件。提交前检查更改列表，排除 `node_modules/`、`dist/`、日历数据、测试用户目录和本机备份。

可直接用于 GitHub **About** 的项目介绍

> Windows 桌面日历，支持中文快速录入、重复日程、待办截止日、可折叠日程摘要和自定义数据目录。

建议的 Topics 为 `windows`、`electron`、`calendar`、`desktop-widget`、`todo` 和 `javascript`。启用 Issues 后，用户可以选择问题反馈或功能建议表单。

## 方式一 · 通过 GitHub Actions 创建草稿

1. 检查 `package.json` 和 `package-lock.json` 的项目版本。例子使用 `1.4.0`。对应的发行说明放在 `docs/releases/v1.4.0.md`。
2. 提交源码并推送到目标仓库，确认 Windows tests 通过。仓库需允许 Actions 运行，创建草稿的任务需要 `contents: write` 权限。
3. 在准备发布的提交上打标签并推送。以下命令假设 Git 远端名为 `origin`。

```powershell
git tag -a v1.4.0 -m "DeskCalendar v1.4.0"
git push origin v1.4.0
```

4. 在 **Actions → Draft Windows release** 查看进度。流程会校验标签、运行测试、打包并复核 SHA-256。通过后将 ZIP、校验文件和发行说明放进 **Releases** 草稿。
5. 下载草稿附件，在独立目录试运行。核对标题、说明和文件后，点击 **Publish release**。工作流不会自动公开草稿，已有同标签的发布也不会被覆盖。

## 方式二 · 手动上传本地构建

已有 Windows ZIP 和配套校验文件时可以直接从第 2 步开始。

1. 在 Windows x64 上安装 x64 Node.js 22.12 或更高版本。项目根目录使用 PowerShell 执行以下命令。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run release
```

2. 打开仓库的 **Releases → Draft a new release**，选择或创建标签 `v1.4.0`，目标为准备发布的源码提交。标题填 `DeskCalendar v1.4.0`，正文复制[本版发行说明](releases/v1.4.0.md)的 Markdown 原文。
3. 上传同一次构建的两个文件。GitHub 会单独生成源码压缩包。

   - `dist/DeskCalendar-v1.4.0-win-x64.zip`
   - `dist/DeskCalendar-v1.4.0-win-x64.zip.sha256`

4. 先保存草稿，按发行说明核对附件并试运行，再发布。同一标签只需选择一种发布方式。不要混用本地和 Actions 的校验文件，两次打包可能因文件时间戳不同而产生不同的哈希值。

## 发布前检查

- 解压后可以启动，托盘菜单可用，快速输入、折叠和设置正常。
- 使用[独立数据目录](../CONTRIBUTING.md)验证新建、重启、数据迁移和恢复默认位置。升级验证请用模拟数据。
- 确认包内有 `README.txt`、`LICENSE-DeskCalendar.txt`、`THIRD_PARTY_NOTICES.md`、`licenses/` 和 Electron 自带声明。
- 更新版本时同步更改版本号、发行说明文件名、README 链接和下载示例。正式发布后发生修复时使用新版本号。
