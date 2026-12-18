import { watch } from "node:fs";
import { page } from "./page.js";

// Keep the static file usable for direct previews, even when the browser is closed.
async function rebuild() {
  const html = await page();
  await Bun.write("index.html", html);
  return html;
}

let html = await rebuild();
let timer;
watch("src", (_, name) => {
  if (name !== "content.yaml" && name !== "index.html") return;
  // Editors can emit several events for one save, including file replacement.
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      html = await rebuild();
      server.publish("preview", "reload");
    } catch (error) {
      console.error("Keeping the last valid page.", error);
    }
  }, 100);
});

const reloadScript = `<script>
  const preview = new WebSocket("ws://" + location.host + "/reload");
  preview.onmessage = () => location.reload();
</script>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 4317),
  websocket: {
    open(socket) { socket.subscribe("preview"); },
    message() {},
  },
  async fetch(request, server) {
    const { pathname } = new URL(request.url);
    if (pathname === "/reload" && server.upgrade(request)) return;
    if (pathname === "/" || pathname === "/index.html") {
      return new Response(html.replace("</body>", reloadScript + "</body>"), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (pathname === "/interests.js") {
      const build = await Bun.build({
        entrypoints: ["src/interests.ts"],
        target: "browser",
        format: "iife",
      });
      if (!build.success) {
        console.error(build.logs);
        return new Response("Gallery build failed", { status: 500 });
      }
      return new Response(build.outputs[0], { headers: { "Cache-Control": "no-store" } });
    }
    const name = pathname.slice(1);
    if (/^[a-zA-Z0-9_-]+(?:\.mesh)?\.(html|css|js|mp3|webp|jpg|pdf|gpg)$/.test(name)) {
      const file = Bun.file(name);
      if (await file.exists()) return new Response(file);
    }
    return new Response("Not found", { status: 404 });
  },
});
console.log("Portfolio running at " + server.url);
