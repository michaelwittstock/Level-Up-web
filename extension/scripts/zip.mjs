// release/level-up-extension-<version>.zip, with a folder inside ready for "Load unpacked".
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
const { version } = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
if (version !== JSON.parse(readFileSync("package.json", "utf8")).version) throw new Error("manifest.json and package.json have different versions");
const name = `level-up-extension-${version}`;
rmSync("release", { recursive: true, force: true });
mkdirSync("release");
cpSync("dist", `release/${name}`, { recursive: true });
execSync(`cd release && zip -qr ${name}.zip ${name}`);
console.log(`release/${name}.zip`);
