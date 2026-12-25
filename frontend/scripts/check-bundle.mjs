import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const LIMIT = 135_000; // gzipped bytes of the main chunk
const html = readFileSync("dist/index.html", "utf8");
const entry = /assets\/[^"]+\.js/.exec(html)?.[0];
if (!entry) { console.error("bundle check: no entry chunk found", readdirSync("dist")); process.exit(1); }
const size = gzipSync(readFileSync(`dist/${entry}`), { level: 9 }).length;
console.log(`main chunk ${size} bytes gzipped (limit ${LIMIT})`);
if (size > LIMIT) process.exit(1);
