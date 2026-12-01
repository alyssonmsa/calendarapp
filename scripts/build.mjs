import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });

const shared = { entryPoints: ["src/index.ts"], bundle: true, target: "es2020", sourcemap: true };

await build({ ...shared, format: "esm", outfile: "dist/calendarapp.esm.js" });
await build({ ...shared, format: "iife", globalName: "CalendarApp", outfile: "dist/calendarapp.js" });
await build({ ...shared, format: "iife", globalName: "CalendarApp", minify: true, outfile: "dist/calendarapp.min.js" });
await copyFile("src/agenda.css", "dist/calendarapp.css");

console.log("built dist/");
