<p align="center">
  <img src="../assets/icon.png" width="80" alt="DDL Calendar">
</p>

<h1 align="center">DDL Calendar</h1>

<p align="center"><em>Deadline Driven Life</em></p>

<p align="center">
  <strong>A Windows desktop calendar for computer science researchers</strong><br>
  Track CCF conference deadlines alongside experiments, lab meetings and tasks.
</p>

<p align="center">
  <a href="../README.md">简体中文</a> ·
  <a href="#run-the-app">Download and run</a> ·
  <a href="guide.md">User guide in Chinese</a> ·
  <a href="../LICENSE">License</a>
</p>

<p align="center"><em>Experiments today, lab meeting tomorrow, seven days until the full paper is due.</em></p>

![Monthly calendar and experiment schedule alongside a compact agenda and separate SIGIR abstract and paper deadlines](images/deskcalendar.png)

## Track conference deadlines

In the SIGIR 2027 example above, the full paper is due in **seven days**, but the abstract is due in **nine hours**. Click the conference list below the date to check both deadlines.

- Filter by artificial intelligence or information retrieval and by CCF rank A or B. The monthly view shows the next two conferences by full-paper deadline. The compact view can show the nearest one.
- Click **＋** beside each deadline you want to add. Open **设置 → 日程提醒** to get a Windows notification at the scheduled time or 5, 10 or 15 minutes earlier.
- The conference list uses Beijing time. Calendar events use your computer’s local time zone. If a deadline changes, update the event you previously added.

This version covers the 2027 editions of CCF A/B conferences in AI and selected information retrieval venues, using data from [CCFDDL](https://ccfddl.com/). The screenshot uses sample events and a snapshot of the conference feed. Confirm dates on the conference website before submitting.

## Run the app

The app runs on **Windows x64**. Its interface and quick-entry commands are in **Simplified Chinese**.

1. Open **Releases** in this repository and download the asset ending in `-win-x64.zip`. The v1.4.0 package is named `DeskCalendar-v1.4.0-win-x64.zip`.
2. Extract the entire ZIP and run `DeskCalendar.exe`. No separate Node.js installation is needed.
3. Click the calendar icon in the system tray to show the widget, or press **Alt + Shift + C** to add an event.

The Windows build is unsigned. To verify your download, compare the result of `Get-FileHash -Algorithm SHA256` with the matching `.zip.sha256` file.

## Plan your week

| Type this in the quick-entry field | Result |
| --- | --- |
| `今晚 19:00 跑消融实验` | Run an ablation study tonight at 19:00. |
| `每周三 14:00 组会 共8次` | Schedule eight Wednesday lab meetings at 14:00. |
| `待办 明天 17:00 核对投稿清单` | Add a submission checklist task due tomorrow at 17:00. |
| `待办 补一组对照实验` | Add an undated task to run another control experiment. |
| `周日 9:00 去公园散步` | Take a walk in the park on Sunday at 09:00. |

Click **折叠** to switch to a compact agenda. In the expanded view, open the gear menu and select **折叠视图** to customize the date range, number of events, tasks and conference countdown. Each view remembers its own position and size.

## Data and network access

Events, tasks and settings are stored locally as plain JSON in `%APPDATA%\DeskCalendar` by default. To move them and their backups, select **设置 → 数据与应用 → 更改位置** and choose an empty folder. New runtime caches follow the selected location on the next launch. Back up your data before upgrading.

Calendar entries work offline. Conference deadline updates fetch public [CCFDDL](https://ccfddl.com/) data without sending your events or tasks. This feature is enabled by default and can be disabled under **设置 → 外观**.

## Development

On Windows x64, install x64 Node.js 22.12 or later. Run `npm ci`, `npm test` and `npm start` from the repository root. Use `npm run release` for a Windows ZIP and SHA-256 checksum. See the [contributing guide](../CONTRIBUTING.md) for an isolated test profile.

© 2026 [free-lamb](https://github.com/free-lamb) · [MIT](../LICENSE) · [Third-party notices](../THIRD_PARTY_NOTICES.md)
