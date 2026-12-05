# LevelDesk

<img src="ui/public/app-icon.png" alt="LevelDesk app icon" width="64" height="64">

LevelDesk is a local Windows workspace for game and level designers. Keep visual references, design docs, gameplay tables, tasks, and schedules together in one project.

**[Download for Windows](https://github.com/SatsiukVladyslav/LevelDesk/releases/latest/download/LevelDesk-win-x64.zip)** · [All releases](https://github.com/SatsiukVladyslav/LevelDesk/releases) · [Share feedback](https://github.com/SatsiukVladyslav/LevelDesk/discussions) · [Report a bug](https://github.com/SatsiukVladyslav/LevelDesk/issues/new)

## What you can do

- **Reference boards.** Import images by drag and drop, clipboard, or file picker. Add an optional caption to any image. Sketch with a pen, add shapes and text, and attach arrows to objects. Press T at its physical key position on any layout, then click to type or drag to size a text box. Click outside to finish editing. Esc returns to the pointer.
  - Drag a selection box or use Shift+click to select several objects. Ctrl+A selects the whole board. Drag any selected object to move the selection, or press Delete to remove it. Ctrl+Z undoes the operation in one step.
  - Hold the middle mouse button to pan and release it to resume the active tool. Text editing, shape creation, and attaching a line or arrow at its final endpoint return to the pointer when finished.
- **Documents and tables.** Edit design notes and arrange gameplay or level data in simple grids. Drag rows and columns to reorder them.
- **Task boards.** Organize tasks in custom columns. Each card has an editable title, a date-only deadline, and a note.
- **Timelines.** See deadlines from task boards on a calendar, move them by dragging, and group tasks into collapsible phases.

## Getting started

1. Download and extract the Windows x64 ZIP into a folder.
2. Launch LevelDesk.exe from that folder. LevelDesk requires the .NET 10 Desktop Runtime and WebView2 Runtime.
3. Create a project and select where to store it. Choose a level in the sidebar to open its board or add a document, table, task board, or timeline.

Use the menu beside a sidebar tab to delete it. A deleted board can be replaced with a new empty board through the level’s Add menu.

LevelDesk 0.5.8 upgrades project files to format 6 and keeps the calendar date of each existing deadline. Keep a copy of your project folder if you need to open it in an earlier version.

Projects are stored locally. To move or back up a project, close it and copy the entire project folder, including the assets directory. On a normal exit, LevelDesk remembers your last project and page, as well as the window position and size.

## Feedback

Use [Discussions](https://github.com/SatsiukVladyslav/LevelDesk/discussions) to ask questions, share feedback, or suggest features. For reproducible bugs, [open an issue](https://github.com/SatsiukVladyslav/LevelDesk/issues/new) and include your LevelDesk version, Windows version, and steps to reproduce the problem.

## Building from source

On Windows, install the .NET 10 SDK and Node.js 22, then run ./build.ps1 from the repository root in PowerShell. The Windows package is placed in releases/<version>/win-x64. GitHub Actions builds and publishes a ZIP when a matching version tag is pushed.

[Changelog](CHANGELOG.md) · [Project documentation](docs/PROJECT.md)
