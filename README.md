# Text to Massing

AI-powered 3D massing generator from text.

**Live demo:** https://painkillerkhant-cmd.github.io/text-to-massing/ (static - uses the local parser; Groq extraction needs the local server)

![Text to Massing UI](docs/screenshot.png)

Turn a building idea into massing parameters and an interactive Three.js preview - no build step, no dependencies.

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-0.160-000000?logo=three.js)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

## Features

- **Text-to-parameters**: Converts a prompt into massing parameters.
- **Groq-powered extraction (optional)**: Better parameter extraction through Groq, proxied by the small Node server so the API key never reaches the browser.
- **Local fallback parser**: Works without an API key using rule-based parsing (meters/feet, `24m x 18m` footprints, `24-30m` ranges, per-floor heights).
- **Multiple massing blocks**: Stack several volumes (e.g. podium + tower), each with its own size, floors, shape and color.
- **Reorder blocks**: Move blocks up or down in the stack.
- **Share links & auto-save**: The current setup is auto-saved in your browser, and Share link copies a URL that restores it exactly.
- **PNG export**: Save the 3D preview as an image.
- **GLB/OBJ export**: Download the massing as a binary glTF or Wavefront OBJ model.
- **Presets**: Save and load whole parameter sets in your browser (localStorage).
- **Validation warnings**: Flags implausible combinations, e.g. floor heights below 2.4m.
- **3D preview**: Interactive orbit/zoom model rendered with Three.js.

## Quick Start

Requires Node 18+ and a modern browser.

```bash
git clone https://github.com/painkillerkhant-cmd/text-to-massing.git
cd text-to-massing
node server.mjs
```

Open http://localhost:8000.

With AI extraction (optional):

```bash
GROQ_API_KEY=gsk_... node server.mjs
```

The server also serves the static files, so the local parser works without any key. Any static server works too:

```bash
python3 -m http.server 8000
```

## Usage

1. Type a building idea, e.g. *"A modern 8-floor office tower, 30m wide, 20m deep, light blue glass"*.
2. Press **Generate massing** - Groq extracts the parameters when the server has a key, otherwise the local parser is used.
3. Fine-tune width, depth, height, floors, shape and color, then press **Apply parameters**.
4. Use **Add block** to stack more volumes (podium, tower, crown...) - each block has its own parameters.
5. Save combinations as **presets**, and **Export PNG** to capture the preview.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | *(unset)* | Enables AI extraction via the `/api/groq` proxy |
| `PORT` | `8000` | Port of the Node server |

The API key stays on the server and is never sent to the browser.

## 3D Preview

Exported from the app:

![Massing preview](docs/preview.png)

## Project Structure

```text
.
├── index.html      # App UI
├── styles.css      # Styling
├── app.js          # UI wiring + Three.js rendering
├── params.js       # Prompt parsing, validation (no DOM)
├── params.test.mjs # Node tests for params.js
├── server.mjs      # Static server + Groq proxy (no dependencies)
├── docs/           # Screenshots for this README
├── .gitignore
├── LICENSE
└── README.md
```

## Tests

```bash
node params.test.mjs
```

## Example Prompts

- `A 12 floor residential tower, 24m wide and 18m deep, warm white`
- `Modern cylindrical hotel, 40 meters tall, 20m diameter, teal`
- `Small retail box, 3 floors, 15m by 12m, gray`
- `80 feet tall warehouse, light gray`

## Tech Stack

- HTML / CSS / JavaScript
- [Three.js](https://threejs.org/) (via import map from unpkg)
- Node.js (static server + Groq proxy, no dependencies)
- [Groq API](https://groq.com/) (optional)

## License

MIT
