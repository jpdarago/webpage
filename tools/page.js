function lookup(data, path) {
  const value = path.split(".").reduce((obj, key) => obj?.[key], data);
  if (value == null) throw new Error("Missing page content: " + path);
  return value;
}

// Expand list blocks and escape all substitutions before inserting them into HTML.
function render(template, data) {
  return template.replace(/ *{{#([\w.]+)}}\n([\s\S]*?) *{{\/\1}}\n|{{([\w.]+)}}/g,
    (_, list, block, field) => {
      if (list) {
        return lookup(data, list).map(item =>
          render(block, typeof item === "string" ? { text: item } : item)
        ).join("");
      }
      const text = Bun.escapeHTML(String(lookup(data, field)));
      if (field !== "description") return text;
      return text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
    });
}

export async function page() {
  const content = Bun.YAML.parse(await Bun.file("src/content.yaml").text());
  const { interests, animation } = content;
  for (const model of [interests.bjj, interests.lifting, interests.bass]) {
    model.rotate = interests.rotate.replace("{name}", () => model.name);
  }
  if (animation.scenes.length !== 3) throw new Error("Expected three landscape scene names");
  animation.sceneNames = JSON.stringify(animation.scenes);
  const template = await Bun.file("src/index.html").text();
  return render(template, content);
}

if (import.meta.main) await Bun.write("index.html", await page());
