<p align="center">
  <img src="assets/icon.png" width="80" alt="DDL Calendar">
</p>

<h1 align="center">DDL Calendar · 科研日历</h1>

<p align="center"><em>Deadline Driven Life</em></p>

<p align="center">
  <strong>一款为计算机科研人设计的 Windows 桌面日历</strong><br>
  CCF 会议截稿追踪 · 日程管理 · 待办提醒 · 桌面常驻
</p>

<p align="center">
  <a href="#下载与运行">下载与运行</a> ·
  <a href="#追踪会议截稿">追踪会议截稿</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="docs/releases/v1.4.0.md">发行说明</a> ·
  <a href="docs/README.en.md">English</a>
</p>

<p align="center"><em>今天跑实验，明天开组会，距离全文截稿还有 7 天。</em></p>

![左侧为月历、待办和当天的实验安排，右侧为折叠视图和 SIGIR 摘要、全文截稿倒计时](docs/images/deskcalendar.png)

## 追踪会议截稿

看一眼上图的 SIGIR 2027。**全文还有 7 天，摘要却只剩 9 小时。** 点开日期下方的会议列表，就能分别查看两个截止时间，把它们加进自己的日程。

1. **选会议**。按人工智能或信息检索筛选，再选 CCF A 类、B 类或两者。展开时，日期下方显示最近两场会议的全文截稿倒计时。折叠后仍可看到最近一场。
2. **加提醒**。点摘要或全文时间旁的 **＋**，分别加入日程。在 **设置 → 日程提醒** 中选择准时或提前 5、10、15 分钟通知。
3. **核对时间**。会议列表显示北京时间，加入日历后按电脑本地时区安排。若会议延期，请手动调整已经加入的日程。

当前版本收录 [CCFDDL](https://ccfddl.com/) 中 2027 届 CCF A/B 类人工智能及部分信息检索会议。图中是示例日程和会议数据快照，实际投稿时间以会议官网为准。

## 下载与运行

1. 打开本仓库的 **Releases**，在 **Assets** 中下载以 `-win-x64.zip` 结尾的 Windows 压缩包。v1.4.0 的文件名为 `DeskCalendar-v1.4.0-win-x64.zip`。
2. **完整解压**并保留所有子目录。双击 `DeskCalendar.exe` 即可运行，无需安装 Node.js。
3. 按 **Alt + Shift + C**，输入 `明天 15:30 组会` 并按回车。找不到窗口时，单击系统托盘中的日历图标。

适用于 **Windows x64**，界面为简体中文。GitHub 自动生成的 `Source code` 压缩包供开发者使用。当前 Windows 程序未做代码签名，可按[发行说明](docs/releases/v1.4.0.md)核对 SHA-256。

## 从一次实验到每周组会

在底部输入框写下安排，按回车保存。

| 输入 | 日历会怎么记 |
| --- | --- |
| `今晚 19:00 跑消融实验` | 在今天晚上 7 点添加日程。 |
| `每周三 14:00 组会 共8次` | 连续安排 8 次组会。临时调时间时，可以只改其中一次。 |
| `待办 明天 17:00 核对投稿清单` | 添加一项有明确截止时间的待办。 |
| `待办 补一组对照实验` | 先记下要做的事，没设截止日就不会逾期。 |
| `周日 9:00 去公园散步` | 给周末也留一点时间。 |

写论文时，点右上角 **折叠**，只看接下来的几项安排。展开后点齿轮，在 **设置 → 折叠视图** 里调整天数、日程上限、待办和会议截稿。两种视图分别记住窗口位置与大小。

更多操作见[使用指南](docs/guide.md)，包括深浅主题、时间段、开机启动和迁移数据。

## 本地数据与隐私

- 日程、待办和设置默认以明文 JSON 保存在 `%APPDATA%\DeskCalendar`。在 **设置 → 数据与应用 → 更改位置** 中选择空文件夹，可以迁移数据和备份。新缓存会在下次启动时写到所选位置。
- 日常记录可以离线使用。默认开启的会议截稿功能会向 [CCFDDL](https://ccfddl.com/) 请求公开会议数据，请求中不包含个人日程或待办。可在 **设置 → 外观** 关闭。
- 更新前建议备份数据。反馈问题时请遮挡截图中的个人信息，避免上传数据目录。

## 从源码运行

在 Windows x64 上安装 **Node.js 22.12+** 和 npm，在项目根目录运行以下命令。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

`npm run pack` 生成可运行目录，`npm run release` 构建 Windows ZIP 及其 SHA-256 校验文件。详见[发布指南](docs/publishing.md)。开发时可按[贡献指南](CONTRIBUTING.md)配置独立数据目录。

## 反馈与许可

欢迎通过本仓库的 **Issues** 报告问题或提出建议，也欢迎提交 Pull Request。

© 2026 [free-lamb](https://github.com/free-lamb) · [MIT License](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
