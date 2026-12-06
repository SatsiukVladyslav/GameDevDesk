# GameDevDesk

**Your entire game development workspace.**

<img src="ui/public/app-icon.png" alt="GameDevDesk app icon" width="64" height="64">

Keep visual references, game design documents, diagrams, tasks, and timelines together in one local Windows project.

**[Download for Windows](https://github.com/SatsiukVladyslav/GameDevDesk/releases/latest/download/GameDevDesk-win-x64.zip)** · [All releases](https://github.com/SatsiukVladyslav/GameDevDesk/releases) · [Share feedback](https://github.com/SatsiukVladyslav/GameDevDesk/discussions) · [Report a bug](https://github.com/SatsiukVladyslav/GameDevDesk/issues/new)

## What you can do

- **Reference boards.** Import images by drag and drop, clipboard, or file picker. Add an optional caption to any image. Sketch with a pen, add shapes and text, and attach arrows to objects. Press T at its physical key position on any layout, then click to type or drag to size a text box. Click outside to finish editing. Esc returns to the pointer.
  - Drag a selection box or use Shift+click to select several objects. Ctrl+A selects the whole board. Drag any selected object to move the selection, or press Delete to remove it. Ctrl+Z undoes the operation in one step.
  - Hold the middle mouse button to pan and release it to resume the active tool. Text editing, shape creation, and attaching a line or arrow at its final endpoint return to the pointer when finished.
- **Documents and tables.** Edit design notes and arrange gameplay or level data in simple grids. Drag rows and columns to reorder them.
- **Task boards.** Organize tasks in custom columns. Each card has an editable title, a date-only deadline, and a note.
- **Timelines.** See one full-width timeline row per task and drag a task to move its deadline.

The local source checkout is in D:\Projects\application\GameDevDesk.

## Getting started

1. Download and extract the Windows x64 ZIP into a folder.
2. Launch GameDevDesk.exe from that folder. GameDevDesk requires the .NET 10 Desktop Runtime and WebView2 Runtime.
3. Select **Create project** at the top of the project list and choose where to store it. Use the ellipsis beside an existing project to edit its display name. Choose a level in the sidebar to open its board or add a document, table, task board, or timeline.

Use the ellipsis beside a level or material to rename or delete it. Deleting a level also removes its materials. Each project keeps at least one level. Drag levels or their tabs in the sidebar to change their saved order. A deleted board can be replaced with a new empty board through the level’s Add menu.

Use the floating toolbar at the bottom of a document to change font size, bold, italic, underline, text color and highlighting. On the board, toggle the grid with the grid button. Enter a whole number of centimeters in the size field or adjust it with the adjacent minus and plus buttons in 1 cm steps. Each board saves its own setting. Scroll the timeline with the wheel or drag it with the middle or right mouse button. The task editor keeps the deadline in the right panel.

GameDevDesk opens existing .leveldesk projects and retains your recent projects and window settings. Version 0.7.0 upgrades projects to format 7, which stores sidebar order and formatted documents. Older versions require a project copy made before the upgrade.

Projects are stored locally. To move or back up a project, close it and copy the entire project folder, including the assets directory. On a normal exit, GameDevDesk remembers your last project and page, as well as the window position and size.

## Feedback

Use [Discussions](https://github.com/SatsiukVladyslav/GameDevDesk/discussions) to ask questions, share feedback, or suggest features. For reproducible bugs, [open an issue](https://github.com/SatsiukVladyslav/GameDevDesk/issues/new) and include your GameDevDesk version, Windows version, and steps to reproduce the problem.

## Building from source

On Windows, install the .NET 10 SDK and Node.js 22, then run ./build.ps1 from the repository root in PowerShell. The Windows package is placed in releases/<version>/win-x64. GitHub Actions builds and publishes a ZIP when a matching version tag is pushed.

[Changelog](CHANGELOG.md) · [Project documentation](docs/PROJECT.md)
