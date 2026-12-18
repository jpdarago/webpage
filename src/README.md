# Editing the portfolio

Edit [content.yaml](content.yaml) for the homepage text and links. Keep the
indentation and copy an existing list item to add a paragraph, project, or
job. Use `>-` for text that wraps across lines, or quote values containing
a colon followed by a space. Project and job descriptions support
`[link text](https://example.com)`.

Run `devenv up` and open http://127.0.0.1:4317/ once. Saving the YAML
or HTML template regenerates the root `index.html` and reloads the preview.
If you open the root file directly, refresh it manually after regeneration.
In a `devenv shell`, run `bun run build` before committing or deploying.
Include the generated root `index.html`. The layout lives in `src/index.html`.
The hero name is drawn as SVG artwork in that template. The YAML name
controls its accessible label, the browser title and the photo description.

# Gallery development

From the repository root, run `devenv up` to start the Bun server at
http://127.0.0.1:4317/#interests. Alternatively, run `devenv shell` and
then `bun run dev`. Set `PORT` to override the default. Refresh the page
after editing `src/interests.ts`. The server bundles it on request.

Inside the shell, `bun run check` runs strict TypeScript checks.
Run `bun run build` before committing gallery changes. Include the generated
root `interests.js` so the static deployment and direct file previews work
without Bun. The three lazy-loaded mesh scripts and their WebP posters
are already packed and require no build step.

To regenerate the four-string bass mesh and matching poster, run
`blender -b --factory-startup --python-exit-code 1 -P tools/bass.py` from
the repository root with Blender 4.4 and ImageMagick installed. The gi and
barbell use the separate Meshy packer in `tools/pack.py`.
