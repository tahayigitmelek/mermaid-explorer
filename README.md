# Mermaid Explorer

**Edit Mermaid diagrams right where they live in your notes.** Select the pencil on any diagram, change the code with a live preview beside it, and save it back into the note. Or insert a new diagram at the cursor from a starter template.

![The diagram editor: colored code with line numbers on the left, a live preview on the right](assets/editor.png)

<sub>Screenshots show sample diagrams.</sub>

## Features

### An edit button on every diagram

Hover over a rendered diagram in Reading view or Live Preview and select the pencil. On phones and tablets the button is always visible. You can also choose to always show it, or hide it, in the settings.

![A diagram in a note, with the edit button in its corner](assets/note.png)

### A real editor, not a text box

- **Colored code with line numbers**: keywords, arrows, labels, text and comments are easy to tell apart.
- **Live preview**: the diagram redraws as you type, with Obsidian's own Mermaid, so it looks the same as in your note.
- **Zoom and move**: use the buttons, `Cmd/Ctrl` + scroll or a pinch to zoom, and drag to move around. One click fits the diagram back into view.
- **From diagram to code**: select a box, actor or message in the preview and its line is selected in the code.
- **Snippets**: one-tap buttons add common pieces for the current diagram type, such as a node, a message or a subgraph.

### Errors that tell you where

When the code breaks, the line is marked and **Go to line** takes you there. The last working diagram stays on screen, dimmed, until the code works again.

![A sequence diagram with an error on line 6, and the last working diagram dimmed in the preview](assets/error.png)

### Start from a template

**Insert diagram** opens the editor with a starter diagram: flowchart, sequence, class, state, entity relationship, Gantt, pie, mindmap, timeline, user journey, Git graph or quadrant chart. The new block goes on its own lines at the cursor, never inside another code block. It follows your light or dark theme.

![Inserting a sequence diagram, in a light theme](assets/insert-light.png)

### Made for phones too

On narrow screens the editor switches between **Code** and **Preview**.

<table>
  <tr>
    <td><img src="assets/mobile-code.png" width="300" alt="The editor on a phone, showing the code of a mindmap"></td>
    <td><img src="assets/mobile-preview.png" width="300" alt="The editor on a phone, showing the mindmap preview"></td>
  </tr>
</table>

### Safe saving

Only the code inside the diagram's block changes. If the block was changed in the note after you opened it, nothing is written. Diagrams in callouts, quotes and lists keep their formatting. When the note is open in an editor, the change can be undone with **Undo**.

## Usage

| To | Do this |
| --- | --- |
| Edit a diagram | Select the pencil button on it. Or put the cursor inside a `mermaid` code block and run **Edit diagram** from the Command Palette or the right-click menu. |
| Insert a diagram | Run **Insert diagram** from the Command Palette, or right-click in the editor and choose **Insert diagram**. |
| Save | `Cmd/Ctrl + Enter`, or **Save** / **Insert**. |
| Indent | `Tab` and `Shift + Tab`. `Enter` keeps the indentation of the current line. |
| Use it on mobile | Add **Insert diagram** to the editor toolbar under **Settings → Toolbar** for one-tap access. |

## Settings

Open **Settings → Mermaid Explorer**.

| Setting | What it does |
| --- | --- |
| **Alignment** | Place diagrams in your notes on the left, in the center or on the right. |
| **Size** | Keep each diagram's natural size, shrink large diagrams to fit the note, or make every diagram fill the note width. |
| **Edit button** | Show the pencil button on hover, always, or never. |
| **New diagrams start as** | The diagram type **Insert diagram** opens with. |
| **Line numbers** | Show line numbers next to the code. |
| **Syntax highlighting** | Color keywords, arrows, labels and comments in the code. |

Settings need Obsidian 1.13 or later.

## Privacy

Mermaid Explorer works fully offline. It only reads and changes the diagram you are editing and sends nothing anywhere.

## Development

```bash
npm install
npm run dev     # watch and rebuild
npm run build   # type check and production build
npm test        # unit tests
npm run lint
```

To copy every build into a vault, put the path of the vault's `.obsidian/plugins` folder in a `.vault-plugins-dir` file (ignored by git), or set `OBSIDIAN_PLUGINS_DIR`.
