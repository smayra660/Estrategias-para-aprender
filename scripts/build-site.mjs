import { cp, mkdir, rm } from "node:fs/promises";

const output = new URL("../dist/", import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of ["index.html", "manifest.webmanifest", "icon.svg"]) {
  await cp(new URL(`../${file}`, import.meta.url), new URL(file, output));
}

await cp(new URL("../cloudflare/login.html", import.meta.url), new URL("login.html", output));
await cp(new URL("../cloudflare/site-sw.js", import.meta.url), new URL("sw.js", output));
