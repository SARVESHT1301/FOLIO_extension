import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const vendorDir = path.join(root, "extension", "vendor", "tesseract");
fs.mkdirSync(vendorDir, { recursive: true });

const copies = [
  [
    path.join(root, "node_modules", "tesseract.js", "dist", "tesseract.min.js"),
    path.join(vendorDir, "tesseract.min.js"),
  ],
  [
    path.join(root, "node_modules", "tesseract.js", "dist", "worker.min.js"),
    path.join(vendorDir, "worker.min.js"),
  ],
  [
    path.join(root, "node_modules", "tesseract.js-core", "tesseract-core-lstm.wasm.js"),
    path.join(vendorDir, "tesseract-core-lstm.wasm.js"),
  ],
  [
    path.join(root, "node_modules", "tesseract.js-core", "tesseract-core-lstm.wasm"),
    path.join(vendorDir, "tesseract-core-lstm.wasm"),
  ],
];

for (const [src, dest] of copies) {
  if (!fs.existsSync(src)) {
    throw new Error(`Missing Tesseract asset: ${src}`);
  }
  fs.copyFileSync(src, dest);
}

console.log("Extension vendor assets copied to extension/vendor/tesseract/");

