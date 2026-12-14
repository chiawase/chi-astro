#!/usr/bin/env node
// Pre-commit: upload images referenced by staged posts that aren't in the Cloudinary manifest yet.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const MANIFEST = "_cache/cloudinary-manifest.json";
const POSTS = /^src\/(content\/blog|pages)\/.+\.mdx?$/;
const IMAGE_REF = /uploads\/[^\s"'`()<>\[\]{}]+?\.(?:png|jpe?g|webp|gif|avif)/gi;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const staged = git("diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR")
  .split("\0")
  .filter((f) => POSTS.test(f));
if (!staged.length) process.exit(0);

const manifest = fs.existsSync(MANIFEST)
  ? JSON.parse(fs.readFileSync(MANIFEST, "utf8"))
  : {};

// Read the staged version, not the working copy
const refs = new Set();
for (const file of staged) {
  for (const [ref] of git("show", `:${file}`).matchAll(IMAGE_REF)) {
    refs.add(decodeURI(ref));
  }
}

const missing = [...refs].filter((ref) => !manifest[ref]?.secureUrl);
if (!missing.length) process.exit(0);

const notFound = missing.filter((ref) => !fs.existsSync(ref));
if (notFound.length) {
  console.error("Referenced images not found locally:");
  for (const ref of notFound) console.error(`  ${ref}`);
  process.exit(1);
}

console.log(`Uploading ${missing.length} new image(s) to Cloudinary…`);
try {
  execFileSync("npx", ["tsx", "src/scripts/cloudinaryUploadFolder.ts", ...missing], {
    stdio: "inherit",
  });
} catch {
  console.error("Cloudinary upload failed. Commit blocked (skip with --no-verify).");
  process.exit(1);
}

// Include the updated manifest in this commit
git("add", MANIFEST);
