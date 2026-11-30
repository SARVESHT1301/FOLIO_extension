import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

const root = process.cwd();
const extensionDir = path.join(root, "extension");
const zipPath = path.join(root, "extension.zip");

async function addDirectoryToZip(zip, dirPath, relativePath = "") {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const rel = relativePath ? `${relativePath}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      const folderZip = zip.folder(entry.name);
      await addDirectoryToZip(folderZip, fullPath, rel);
    } else {
      const data = fs.readFileSync(fullPath);
      zip.file(entry.name, data);
    }
  }
}

async function packageExtension() {
  console.log("Packaging extension directory into extension.zip...");
  const zip = new JSZip();
  await addDirectoryToZip(zip, extensionDir);

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });

  fs.writeFileSync(zipPath, buffer);
  const sizeMb = (buffer.length / 1024 / 1024).toFixed(2);
  console.log(`Successfully generated ${zipPath} (${sizeMb} MB)`);
}

packageExtension().catch((err) => {
  console.error("Packaging failed:", err);
  process.exit(1);
});
