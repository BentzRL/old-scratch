// Builds one self-contained page, index.html, which GitHub Pages serves from the root.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const font = (family, file, weight) => `@font-face{font-family:"${family}";font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/${file}.woff2`).toString("base64")}) format("woff2")}`;
const css = [
  font("Grenze Gotisch", "grenze-gotisch/files/grenze-gotisch-latin-800-normal", "700 900"),
  font("Grenze", "grenze/files/grenze-latin-500-normal", "400 500"), font("Grenze", "grenze/files/grenze-latin-600-normal", "600 700"),
  readFileSync("src/style.css", "utf8"),
].join("\n");
const js = (await build({ entryPoints: ["src/main.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false })).outputFiles[0].text;
writeFileSync("index.html", readFileSync("src/page.html", "utf8").replace("/*CSS*/", () => css).replace("/*JS*/", () => js.replaceAll("</script", "<\\/script")));
