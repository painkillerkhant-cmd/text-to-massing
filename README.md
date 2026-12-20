# Text to Massing

AI-powered 3D massing generator from text.

Type a building idea in plain language, extract massing parameters (width, depth, height, floors, shape, color), and preview a simple 3D massing model in the browser with Three.js.

## Features

- **Text-to-parameters**: Converts a prompt into massing parameters.
- **Groq-powered extraction (optional)**: Better parameter extraction through Groq, proxied by the small Node server so the API key never reaches the browser.
- **Local fallback parser**: Works without an API key using simple rule-based parsing (supports meters/feet, `24m x 18m` footprints, `24-30m` ranges and per-floor heights).
- **Multiple massing blocks**: Stack several volumes (e.g. podium + tower), each with its own size, floors, shape and color.
- **PNG export**: Save the 3D preview as an image.
- **Presets**: Save and load whole parameter sets in your browser (localStorage).
- **Validation warnings**: Flags implausible combinations, e.g. floor heights below 2.4m.
- **3D preview**: Renders an interactive massing model with Three.js.
- **Lightweight**: Static HTML/CSS/JS project — no build step required.

## Demo (Local)

Run the small Node server (also proxies Groq):

```bash
node server.mjs
# with AI extraction:
GROQ_API_KEY=gsk_... node server.mjs
```

Then visit `http://localhost:8000`.

Or, for the local parser only, any static server works:

```bash
python3 -m http.server 8000
```

## How It Works

1. You enter a prompt, e.g.:
   > "A modern 8-floor office tower, 30m wide, 20m deep, light blue glass."
2. The app extracts parameters:
   - `width`, `depth`, `height`
   - `floors`
   - `shape` (`box` / `cylinder`)
   - `color`
3. Three.js renders a simple massing model you can rotate/zoom.

## Groq API (Optional)

The Node server (`server.mjs`) proxies Groq: the browser calls `/api/groq` and the server adds your key.

- Get a key from Groq.
- Start the server with `GROQ_API_KEY=gsk_... node server.mjs`.
- The key stays on the server and is never sent to the browser.

If the key is missing or the request fails, the app falls back to the local parser.

## Project Structure

```text
.
├── index.html      # App UI
├── styles.css      # Styling
├── app.js          # UI wiring + Three.js rendering
├── params.js       # Prompt parsing, validation (no DOM)
├── params.test.mjs # Node tests for params.js
├── server.mjs      # Static server + Groq proxy (no dependencies)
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

## Tech Stack

- HTML / CSS / JavaScript
- Node.js (static server + Groq proxy, no dependencies)
- [Three.js](https://threejs.org/) (CDN)
- [Groq API](https://groq.com/) (optional)

## Roadmap

- [x] Better prompt parsing and validation
- [x] Multiple massing blocks
- [x] Export model/screenshot
- [x] Backend proxy for API calls
- [x] Save/load presets

## License

MIT
