// Build the portable instrument from exactly the files used by the static site.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const dist = path.resolve(process.argv[2] || path.join(__dirname, "../dist"));
const output = process.argv[3];
if (!output) throw new Error("Usage: node build-offline.cjs <dist directory> <output.html>");
const asset = name => fs.readFileSync(path.join(dist, name), "utf8");
const page = asset("index.html")
  .replace(/<link rel="stylesheet" href="([\w.-]+)">/g, (_, name) => "<style>\n" + asset(name) + "\n</style>")
  .replace(/<script src="([\w.-]+)"><\/script>/g, (_, name) =>
    "<script>\n" + asset(name).replace(/<\/script/gi, "<\\/script") + "\n</script>");
if (/<script[^>]+src=|<link[^>]+rel="stylesheet"/i.test(page)) throw new Error("An external dependency remains");
fs.writeFileSync(output, page);
console.log("Bundled " + Buffer.byteLength(page) + " bytes.");
