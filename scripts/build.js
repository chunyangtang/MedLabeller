const { spawnSync } = require("child_process");
const path = require("path");

const root = path.resolve(__dirname, "..");
const builder = path.join(root, "node_modules", "electron-builder", "cli.js");

const result = spawnSync(process.execPath, [builder, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  shell: false,
  env: {
    ...process.env,
    ELECTRON_CACHE: path.join(root, ".electron-cache"),
    ELECTRON_BUILDER_CACHE: path.join(root, ".electron-builder-cache")
  }
});

if (result.error) {
  console.error(result.error.message);
}

process.exit(result.status === null ? 1 : result.status);
