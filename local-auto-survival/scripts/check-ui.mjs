import { readFileSync } from "node:fs";
import vm from "node:vm";

for (const file of ["../public/index.html", "../public/competitors.html"]) {
  const html = readFileSync(new URL(file, import.meta.url), "utf8");
  const start = html.indexOf("<script>");
  const end = html.indexOf("</script>", start + 8);
  if (start < 0 || end < 0 || html.indexOf("<script>", start + 8) >= 0) {
    throw new Error(file + ": expected exactly one inline application script.");
  }
  new vm.Script(html.slice(start + 8, end), { filename: file + ":inline-script" });
  console.log(file + ": UI JavaScript syntax is valid.");
}
