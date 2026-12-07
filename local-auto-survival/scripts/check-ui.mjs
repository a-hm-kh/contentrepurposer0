import { readFileSync } from "node:fs";
import vm from "node:vm";

for (const file of ["../public/index.html", "../public/competitors.html"]) {
  const html = readFileSync(new URL(file, import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
  if (scripts.length !== 1) throw new Error(file + ": expected exactly one inline application script.");
  new vm.Script(scripts[0][1], { filename: file + ":inline-script" });
  console.log(file + ": UI JavaScript syntax is valid.");
}
