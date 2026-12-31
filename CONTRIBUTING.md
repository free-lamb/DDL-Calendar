# 参与 DeskCalendar 开发

欢迎通过 Issues 报告问题或提出建议。反馈和提交会公开，请使用虚构的日程和待办。截图或粘贴报错前，请遮住姓名、通知和真实路径，避免上传日历文件、设置及备份。

## 在 Windows 上运行

使用 Windows x64 和 Node.js 22.12.0 或更高版本。在项目根目录打开一个新的 PowerShell 窗口，安装锁定的依赖并运行测试。

```powershell
npm.cmd ci
npm.cmd test
```

要检查界面，可以为这次测试单独创建一个临时数据目录。下面的环境变量只在当前 PowerShell 窗口及其子进程中生效。

```powershell
$testPath = Join-Path $env:TEMP ("DeskCalendar-" + [guid]::NewGuid())
$env:DESKCAL_USER_DATA = (New-Item -ItemType Directory -Path $testPath).FullName
npm.cmd start
```

在托盘菜单中选择「退出」后，在同一窗口再次运行 `npm.cmd start`，就可以验证重启后是否保留测试数据。测试迁移时请另选一个空文件夹，避开日常使用的数据目录。

## 提交更改

- 修复问题时，尽量在 `tests/` 下补一个能复现问题的测试。涉及日期计算时使用固定日期，避免结果随测试当天变化。
- 修改界面时，检查深浅主题和较小窗口下的显示。涉及位置记忆时，在展开和折叠状态下分别验证。
- 在拉取请求中说明改动原因、验证步骤和结果。请勿提交 `node_modules/`、`dist/` 或个人数据。
