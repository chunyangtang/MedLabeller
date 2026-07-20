const { app, BrowserWindow, Menu, dialog, ipcMain } = require("electron");
const fs = require("fs/promises");
const path = require("path");
const { pathToFileURL } = require("url");

const DESCRIPTOR_FILE = "dataset.json";
const RESULTS_FILE = "medlabeller-results.json";
const SETTINGS_FILE = "medlabeller-settings.json";
const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".bmp",
  ".gif",
  ".webp",
  ".svg"
]);
const DEFAULT_SHORTCUTS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "0",
  "q",
  "w",
  "e",
  "r",
  "t",
  "y",
  "u",
  "i",
  "o",
  "p"
];
const SMOKE_LABEL_GROUPS = [
  {
    id: "image-quality",
    name: "图像质量",
    required: true,
    selection: "single",
    labels: [
      { name: "Gradable / 可分级", shortcut: "q" },
      { name: "Ungradable / 不可分级", shortcut: "u" }
    ]
  },
  {
    id: "disease-classification",
    name: "疾病分类",
    required: true,
    selection: "multiple",
    labels: [
      { name: "正常", shortcut: "n" },
      { name: "眼底疾病", shortcut: "f" },
      { name: "青光眼", shortcut: "g" },
      { name: "屈光间质混浊", shortcut: "o" },
      { name: "不确定", shortcut: "x" }
    ]
  },
  {
    id: "referral",
    name: "是否需要转诊",
    required: true,
    selection: "single",
    labels: [
      { name: "急诊转诊", shortcut: "1" },
      { name: "常规转诊", shortcut: "2" },
      { name: "不转诊", shortcut: "3" }
    ]
  }
];
const SMOKE_GROUPS = {
  "黄斑前膜": "黄斑前膜",
  "黄斑裂孔": "黄斑裂孔"
};

const runtimeRoot = app.isPackaged
  ? path.join(getPackagedRuntimeParent(), ".medlabeller-runtime")
  : path.join(app.getAppPath(), ".medlabeller-runtime");

app.setPath("userData", runtimeRoot);
app.setPath("sessionData", path.join(runtimeRoot, "session"));
try {
  app.setPath("logs", path.join(runtimeRoot, "logs"));
} catch {
  // Older Electron releases may not expose a logs path on all platforms.
}
app.commandLine.appendSwitch("disable-http-cache");
if (process.argv.includes("--ui-smoke-test")) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch("disable-gpu");
  app.commandLine.appendSwitch("disable-gpu-compositing");
  app.commandLine.appendSwitch("disable-gpu-sandbox");
  app.commandLine.appendSwitch("disable-software-rasterizer");
}

let mainWindow;

function getPackagedRuntimeParent() {
  if (process.platform === "darwin") {
    return path.resolve(path.dirname(process.execPath), "../../..");
  }

  return path.dirname(process.execPath);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 1080,
    minWidth: 980,
    minHeight: 840,
    backgroundColor: "#f6f7f9",
    title: "MedLabeller",
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
}

app.whenReady().then(() => {
  if (process.argv.includes("--smoke-test")) {
    runSmokeTest()
      .then(() => app.quit())
      .catch((error) => {
        console.error(formatError(error));
        app.exit(1);
      });
    return;
  }

  if (process.argv.includes("--ui-smoke-test")) {
    runUiSmokeTest()
      .then(() => app.quit())
      .catch((error) => {
        console.error(formatError(error));
        app.exit(1);
      });
    return;
  }

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

async function runSmokeTest() {
  const smokeDataPath = await createSmokeDataFolder("smoke-data");
  const data = await loadDataFolder(smokeDataPath);
  const imageCount = data.groups.reduce((total, group) => total + group.images.length, 0);

  if (data.labels.length === 0) {
    throw new Error("Smoke test failed: no labels were loaded.");
  }

  if (data.labelGroups.length !== 3 || data.confirmPredefinedLabel) {
    throw new Error("Smoke test failed: grouped labels or confirmation visibility were normalized incorrectly.");
  }

  const singleGroups = data.labelGroups.filter((labelGroup) => labelGroup.selection === "single");
  if (singleGroups.length !== 2 || data.labelGroups.some((labelGroup) => !labelGroup.required)) {
    throw new Error("Smoke test failed: required and selection rules were normalized incorrectly.");
  }

  if (data.groups.length === 0) {
    throw new Error("Smoke test failed: no image groups were loaded.");
  }

  if (imageCount === 0) {
    throw new Error("Smoke test failed: no sample images were loaded.");
  }

  console.log(`Smoke test passed: ${data.groups.length} groups, ${imageCount} images, ${data.labels.length} labels.`);
}

async function runUiSmokeTest() {
  const smokeDataPath = await createSmokeDataFolder("ui-smoke-data");
  const data = await loadDataFolder(smokeDataPath);
  const smokeData = { ...data, results: { version: 1, items: {} } };
  const testWindow = new BrowserWindow({
    show: false,
    width: 1320,
    height: 1080,
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  await testWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  const serializedData = JSON.stringify(smokeData).replace(/</g, "\\u003c");
  const result = await testWindow.webContents.executeJavaScript(`
    (async () => {
      try {
        const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
        const nextFrames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const press = (key) =>
          window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        const activeNames = (selector = document) =>
          Array.from(selector.querySelectorAll(".label-chip.active .label-name")).map((node) => node.textContent);

        openWorkspace(${serializedData});
        await nextFrames();
        const image = document.getElementById("mainImage");
        if (!image.complete) {
          await new Promise((resolve) => image.addEventListener("load", resolve, { once: true }));
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const canvasRect = document.getElementById("imageCanvas").getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        const stageRect = document.getElementById("imageStage").getBoundingClientRect();
        const shortcutRows = new Set(
          Array.from(document.querySelectorAll(".shortcut-strip > span")).map((node) => Math.round(node.getBoundingClientRect().top))
        ).size;
        const objectFit = getComputedStyle(document.getElementById("mainImage")).objectFit;
        const panSliderCount = document.querySelectorAll(".pan-slider").length;
        document.getElementById("zoomInButton").click();
        document.getElementById("zoomInButton").click();
        document.getElementById("zoomInButton").click();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const panXSlider = document.getElementById("panXSlider");
        const panYSlider = document.getElementById("panYSlider");
        const panTransformBefore = image.style.transform;
        if (!panXSlider.disabled) {
          panXSlider.value = "60";
          panXSlider.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (!panYSlider.disabled) {
          panYSlider.value = "60";
          panYSlider.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const panTransformAfter = image.style.transform;
        document.getElementById("zoomResetButton").click();

        const confirmHiddenByDefault = document.getElementById("confirmPredefinedButton").classList.contains("hidden");
        const labelGroupCount = document.querySelectorAll(".label-group").length;
        const labelCount = document.querySelectorAll(".label-chip").length;
        const initialIndex = document.getElementById("imageCounter").textContent;
        press("Enter");
        await wait(120);
        const requiredBlocked = document.getElementById("imageCounter").textContent === initialIndex;
        const invalidGroupCount = document.querySelectorAll(".label-group.invalid").length;

        press("q");
        await wait(40);
        press("u");
        await wait(40);
        const qualitySelections = activeNames(document.querySelector('[data-label-group-id="image-quality"]'));

        press("n");
        await wait(40);
        press("f");
        await wait(40);
        const diseaseSelections = activeNames(document.querySelector('[data-label-group-id="disease-classification"]'));

        press("1");
        await wait(40);
        press("2");
        await wait(40);
        const referralSelections = activeNames(document.querySelector('[data-label-group-id="referral"]'));
        const activeBeforeSubmit = activeNames();

        press("Enter");
        await wait(500);
        const normalAdvanced = document.getElementById("imageCounter").textContent !== initialIndex;
        const firstImagePath = ${serializedData}.groups[0].images[0].relativePath;
        const normalRecord = state.results.items[firstImagePath];
        press("ArrowLeft");
        await wait(150);
        const normalRecordState = document.getElementById("recordState").textContent;
        press("Backspace");
        await wait(150);
        const activeAfterClear = activeNames();

        const confirmationData = {
          ...${serializedData},
          confirmPredefinedLabel: true,
          results: { version: 1, items: {} }
        };
        openWorkspace(confirmationData);
        await nextFrames();
        const confirmVisibleWhenEnabled = !document.getElementById("confirmPredefinedButton").classList.contains("hidden");
        const confirmStartIndex = document.getElementById("imageCounter").textContent;
        press("Enter");
        await wait(500);
        const confirmAdvanced = document.getElementById("imageCounter").textContent !== confirmStartIndex;
        press("ArrowLeft");
        await wait(150);
        const confirmActive = document.getElementById("confirmPredefinedButton").classList.contains("active");

        return {
          ok: true,
          labelCount,
          labelGroupCount,
          objectFit,
          panSliderCount,
          imageFitsCanvas: imageRect.width <= canvasRect.width + 1 && imageRect.height <= canvasRect.height + 1,
          stageUsesHorizontalRoom: stageRect.width > stageRect.height + 80,
          shortcutRows,
          panSliderMoved: panTransformBefore !== panTransformAfter,
          confirmHiddenByDefault,
          confirmVisibleWhenEnabled,
          confirmActive,
          confirmAdvanced,
          requiredBlocked,
          invalidGroupCount,
          qualitySelections,
          diseaseSelections,
          referralSelections,
          activeBeforeSubmit,
          normalAdvanced,
          normalDecision: normalRecord && normalRecord.decision,
          structuredGroupCount: normalRecord && normalRecord.selectedLabelGroups
            ? normalRecord.selectedLabelGroups.length
            : 0,
          normalRecordState,
          activeAfterClear,
        };
      } catch (error) {
        return {
          ok: false,
          error: error && (error.stack || error.message) ? error.stack || error.message : String(error)
        };
      }
    })();
  `);

  if (!result.ok) {
    throw new Error(result.error);
  }

  if (result.labelCount !== data.labels.length) {
    throw new Error(`UI smoke test failed: expected ${data.labels.length} label buttons, found ${result.labelCount}.`);
  }

  if (result.labelGroupCount !== 3 || !result.confirmHiddenByDefault || !result.confirmVisibleWhenEnabled) {
    throw new Error("UI smoke test failed: grouped labels or conditional confirmation visibility did not render correctly.");
  }

  if (
    result.objectFit !== "contain" ||
    !result.imageFitsCanvas ||
    !result.stageUsesHorizontalRoom ||
    result.panSliderCount !== 2 ||
    !result.panSliderMoved
  ) {
    throw new Error("UI smoke test failed: full-image fit or pan sliders did not work.");
  }

  if (result.shortcutRows > 2) {
    throw new Error(`UI smoke test failed: shortcut hints used ${result.shortcutRows} rows.`);
  }

  if (!result.requiredBlocked || result.invalidGroupCount !== 3) {
    throw new Error("UI smoke test failed: required label groups did not block an incomplete submission.");
  }

  if (
    result.qualitySelections.length !== 1 ||
    !result.qualitySelections.includes("Ungradable / 不可分级") ||
    !result.diseaseSelections.includes("正常") ||
    !result.diseaseSelections.includes("眼底疾病") ||
    result.referralSelections.length !== 1 ||
    !result.referralSelections.includes("常规转诊")
  ) {
    throw new Error("UI smoke test failed: single-choice or multi-choice label behavior was incorrect.");
  }

  if (
    !result.normalAdvanced ||
    result.normalDecision !== "labelled" ||
    result.structuredGroupCount !== 3 ||
    result.normalRecordState !== "Labels submitted"
  ) {
    throw new Error("UI smoke test failed: normal grouped submission was not saved and advanced correctly.");
  }

  if (result.activeBeforeSubmit.length !== 4 || result.activeAfterClear.length !== 0) {
    throw new Error("UI smoke test failed: grouped selections or Backspace clear behaved incorrectly.");
  }

  if (!result.confirmAdvanced || !result.confirmActive) {
    throw new Error("UI smoke test failed: explicitly enabled confirmation did not submit and show confirmed state.");
  }

  console.log(
    `UI smoke test passed: ${result.labelCount} labels in ${result.labelGroupCount} groups, required validation, single/multiple choice, conditional confirmation, full-image fit, pan sliders, keyboard submit, and Backspace clear.`
  );
}

async function createSmokeDataFolder(folderName) {
  const smokeDataPath = path.join(runtimeRoot, folderName);
  await fs.rm(smokeDataPath, { recursive: true, force: true });
  await fs.mkdir(smokeDataPath, { recursive: true });
  await writeJson(path.join(smokeDataPath, DESCRIPTOR_FILE), {
    version: 1,
    labelGroups: SMOKE_LABEL_GROUPS,
    folders: SMOKE_GROUPS
  });

  let imageNumber = 1;
  for (const folder of Object.keys(SMOKE_GROUPS)) {
    const groupPath = path.join(smokeDataPath, folder);
    await fs.mkdir(groupPath, { recursive: true });

    for (let index = 0; index < 2; index += 1) {
      const fileName = `synthetic-${String(imageNumber).padStart(2, "0")}.svg`;
      await fs.writeFile(
        path.join(groupPath, fileName),
        createSmokeSvg(SMOKE_GROUPS[folder], imageNumber),
        "utf8"
      );
      imageNumber += 1;
    }
  }

  return smokeDataPath;
}

function createSmokeSvg(label, index) {
  const hue = 28 + index * 14;
  const escapedLabel = escapeXml(label);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
  <rect width="1200" height="900" fill="#f8fafc"/>
  <rect x="60" y="60" width="1080" height="780" rx="24" fill="#ffffff" stroke="#cbd5e1" stroke-width="6"/>
  <circle cx="600" cy="450" r="305" fill="hsl(${hue}, 78%, 66%)"/>
  <circle cx="600" cy="450" r="245" fill="hsl(${hue + 12}, 82%, 58%)" opacity="0.72"/>
  <circle cx="720" cy="340" r="72" fill="#fef3c7" opacity="0.9"/>
  <path d="M345 510 C460 360 670 625 855 455" fill="none" stroke="#7f1d1d" stroke-width="22" stroke-linecap="round" opacity="0.55"/>
  <path d="M365 560 C535 420 650 700 835 520" fill="none" stroke="#991b1b" stroke-width="13" stroke-linecap="round" opacity="0.45"/>
  <text x="90" y="120" font-family="Arial, sans-serif" font-size="36" fill="#334155">Synthetic test image ${index}</text>
  <text x="90" y="780" font-family="Arial, sans-serif" font-size="42" fill="#334155">${escapedLabel}</text>
</svg>
`;
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "\"":
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return character;
    }
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("data:select-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Select data folder",
    properties: ["openDirectory"]
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { ok: true, canceled: true };
  }

  return withErrorBoundary(() => loadDataFolder(result.filePaths[0]));
});

ipcMain.handle("data:reload-folder", async (_event, folderPath) => {
  return withErrorBoundary(() => loadDataFolder(folderPath));
});

ipcMain.handle("data:save-results", async (_event, payload) => {
  return withErrorBoundary(async () => {
    const folderPath = await assertDataFolder(payload.folderPath);
    const output = {
      version: 1,
      updatedAt: new Date().toISOString(),
      items: payload.results && payload.results.items ? payload.results.items : {}
    };

    await writeJson(path.join(folderPath, RESULTS_FILE), output);
    return { ok: true, results: output };
  });
});

ipcMain.handle("data:save-settings", async (_event, payload) => {
  return withErrorBoundary(async () => {
    const folderPath = await assertDataFolder(payload.folderPath);
    const settingsSource = payload.settings || {};
    const labelGroups = normalizeLabelGroups(
      Array.isArray(settingsSource.labelGroups) && settingsSource.labelGroups.length > 0
        ? { labelGroups: settingsSource.labelGroups }
        : { labels: settingsSource.labels || [] }
    );
    const output = {
      version: 1,
      updatedAt: new Date().toISOString(),
      labelGroups
    };

    await writeJson(path.join(folderPath, SETTINGS_FILE), output);
    return { ok: true, settings: { ...output, labels: flattenNormalizedLabelGroups(labelGroups) } };
  });
});

async function withErrorBoundary(task) {
  try {
    return await task();
  } catch (error) {
    return {
      ok: false,
      error: error && error.message ? error.message : String(error)
    };
  }
}

function formatError(error) {
  if (!error) {
    return "Unknown error";
  }

  if (error.stack) {
    return error.stack;
  }

  if (error.message) {
    return error.message;
  }

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

async function loadDataFolder(folderPath) {
  const dataFolder = await assertDataFolder(folderPath);
  const descriptorPath = path.join(dataFolder, DESCRIPTOR_FILE);
  const descriptor = await readJson(descriptorPath);
  const descriptorLabelGroups = normalizeLabelGroups(descriptor);
  const settingsPath = path.join(dataFolder, SETTINGS_FILE);
  const resultPath = path.join(dataFolder, RESULTS_FILE);
  const savedSettings = await readJsonIfExists(settingsPath);
  const savedResults = await readJsonIfExists(resultPath);
  let labelGroups = descriptorLabelGroups;

  if (savedSettings && Array.isArray(savedSettings.labelGroups) && savedSettings.labelGroups.length > 0) {
    labelGroups = normalizeLabelGroups({ labelGroups: savedSettings.labelGroups });
  } else if (
    !Array.isArray(descriptor.labelGroups) &&
    savedSettings &&
    Array.isArray(savedSettings.labels) &&
    savedSettings.labels.length > 0
  ) {
    labelGroups = normalizeLabelGroups({ labels: savedSettings.labels });
  }

  const labels = flattenNormalizedLabelGroups(labelGroups);
  const groups = normalizeGroups(descriptor);

  for (const group of groups) {
    group.images = await listImages(dataFolder, group.folder);
  }

  return {
    ok: true,
    folderPath: dataFolder,
    descriptorFile: DESCRIPTOR_FILE,
    resultsFile: RESULTS_FILE,
    settingsFile: SETTINGS_FILE,
    labels,
    labelGroups,
    confirmPredefinedLabel: normalizeConfirmPredefinedLabel(descriptor),
    groups,
    results: normalizeResults(savedResults),
    settings: {
      version: 1,
      labels,
      labelGroups
    }
  };
}

async function assertDataFolder(folderPath) {
  if (!folderPath || typeof folderPath !== "string") {
    throw new Error("No data folder was selected.");
  }

  const resolved = path.resolve(folderPath);
  const stat = await fs.stat(resolved);
  if (!stat.isDirectory()) {
    throw new Error("The selected location is not a folder.");
  }

  return resolved;
}

async function readJson(filePath) {
  let raw;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      throw new Error(`Missing ${path.basename(filePath)} in the selected folder.`);
    }
    throw error;
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${path.basename(filePath)} contains invalid JSON.`);
  }
}

async function readJsonIfExists(filePath) {
  try {
    return await readJson(filePath);
  } catch (error) {
    if (error && error.message && error.message.startsWith("Missing ")) {
      return null;
    }
    throw error;
  }
}

async function writeJson(filePath, value) {
  const temporaryPath = `${filePath}.tmp`;
  await fs.writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(temporaryPath, filePath);
}

function normalizeResults(results) {
  return {
    version: 1,
    updatedAt: results && results.updatedAt ? results.updatedAt : null,
    items: results && results.items && typeof results.items === "object" ? results.items : {}
  };
}

function normalizeLabelGroups(descriptor) {
  const sourceGroups = descriptor && Array.isArray(descriptor.labelGroups) ? descriptor.labelGroups : null;

  if (!sourceGroups || sourceGroups.length === 0) {
    const labels = normalizeLabels(descriptor && Array.isArray(descriptor.labels) ? descriptor.labels : []);
    if (labels.length === 0) {
      return [];
    }

    const id = "labels";
    const name = "Labels / 标签";
    return [
      {
        id,
        name,
        required: false,
        selection: "multiple",
        labels: labels.map((label) => ({ ...label, groupId: id, groupName: name, category: name }))
      }
    ];
  }

  const usedGroupIds = new Set();
  const normalizedGroups = [];
  const labelSources = [];

  sourceGroups.forEach((entry, index) => {
    const source = entry && typeof entry === "object" ? entry : {};
    const name = String(source.name || source.title || source.id || `Label group ${index + 1}`).trim();
    const baseId = slugify(source.id || name, `label-group-${index + 1}`);
    let id = baseId;
    let suffix = 2;
    while (usedGroupIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedGroupIds.add(id);

    const rawLabels = flattenLabels(source.labels || source.options || source.items || []);
    if (rawLabels.length === 0) {
      throw new Error(`Label group "${name}" must define at least one label.`);
    }

    normalizedGroups.push({
      id,
      name,
      required: source.required === true || source.mandatory === true,
      selection: normalizeSelectionMode(source.selection || source.choice || source.mode, source.multiple)
    });

    rawLabels.forEach((label) => {
      labelSources.push({
        ...label,
        groupId: id,
        groupName: name,
        category: name
      });
    });
  });

  const labels = normalizeLabels(labelSources);
  return normalizedGroups.map((group) => ({
    ...group,
    labels: labels.filter((label) => label.groupId === group.id)
  }));
}

function normalizeSelectionMode(value, multiple) {
  const normalized = String(value || "").trim().toLowerCase();
  if (["single", "one", "radio", "single-choice", "single_choice"].includes(normalized)) {
    return "single";
  }
  if (["multiple", "multi", "checkbox", "multi-choice", "multi_choice"].includes(normalized)) {
    return "multiple";
  }
  return multiple === false ? "single" : "multiple";
}

function flattenNormalizedLabelGroups(labelGroups) {
  return labelGroups.flatMap((group) => group.labels || []);
}

function normalizeConfirmPredefinedLabel(descriptor) {
  if (!descriptor || typeof descriptor !== "object") {
    return false;
  }

  const setting = descriptor.confirmPredefinedLabel ?? descriptor.confirmLabel;
  if (setting === true) {
    return true;
  }

  return Boolean(setting && typeof setting === "object" && setting.enabled === true);
}

function normalizeLabels(labels) {
  const usedIds = new Set();

  return flattenLabels(labels)
    .map((label, index) => {
      const source = typeof label === "string" ? { name: label } : label || {};
      const name = String(source.name || source.label || "").trim();
      if (!name) {
        return null;
      }

      const baseId = slugify(source.id || name, `label-${index + 1}`);
      let id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(id);

      const shortcutSource = source.shortcut == null ? source.key : source.shortcut;
      let shortcut = shortcutSource == null ? DEFAULT_SHORTCUTS[index] || "" : String(shortcutSource);
      shortcut = shortcut.trim().slice(0, 1);

      return {
        id,
        name,
        shortcut,
        category: String(source.category || source.groupName || "").trim(),
        groupId: String(source.groupId || "").trim(),
        groupName: String(source.groupName || source.category || "").trim()
      };
    })
    .filter(Boolean);
}

function flattenLabels(labels) {
  const flattened = [];

  appendLabelSource(labels, 0, "");
  return flattened;

  function appendLabelSource(source, index, inheritedCategory) {
    if (source == null) {
      return;
    }

    if (typeof source === "string") {
      flattened.push({ name: source, category: inheritedCategory });
      return;
    }

    if (Array.isArray(source)) {
      source.forEach((entry, entryIndex) => {
        const isStandaloneEntry = typeof entry === "string" || isSingleLabelObject(entry);
        const entryCategory = inheritedCategory || isStandaloneEntry ? inheritedCategory : `Label set ${entryIndex + 1}`;
        appendLabelSource(entry, entryIndex, entryCategory);
      });
      return;
    }

    if (typeof source !== "object") {
      return;
    }

    if (isSingleLabelObject(source)) {
      flattened.push({
        ...source,
        category: String(source.category || inheritedCategory || "").trim()
      });
      return;
    }

    const groupCategory = String(
      source.category || source.group || source.groupName || source.title || inheritedCategory || `Label set ${index + 1}`
    ).trim();
    const items = source.items || source.labels || source.options;

    if (items && typeof items === "object") {
      if (Array.isArray(items)) {
        appendLabelSource(items, 0, groupCategory);
      } else {
        appendLabelMap(items, groupCategory);
      }
      return;
    }

    appendLabelMap(source, groupCategory);
  }

  function appendLabelMap(source, category) {
    Object.entries(source).forEach(([name, value]) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        flattened.push({
          ...value,
          name: value.name || value.label || name,
          shortcut: value.shortcut == null ? value.key : value.shortcut,
          category: String(value.category || category || "").trim()
        });
        return;
      }

      flattened.push({
        name,
        shortcut: value == null ? "" : String(value),
        category
      });
    });
  }
}

function isSingleLabelObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  if (value.items || value.labels || value.options) {
    return false;
  }

  return (
    Object.prototype.hasOwnProperty.call(value, "name") ||
    Object.prototype.hasOwnProperty.call(value, "label") ||
    Object.prototype.hasOwnProperty.call(value, "shortcut") ||
    Object.prototype.hasOwnProperty.call(value, "key") ||
    Object.prototype.hasOwnProperty.call(value, "id")
  );
}

function normalizeGroups(descriptor) {
  const source = descriptor.folders || descriptor.folderLabels || descriptor.groups || {};
  const groups = [];

  if (Array.isArray(source)) {
    source.forEach((entry, index) => {
      const folder = String(entry.folder || entry.path || entry.id || "").trim();
      if (!folder) {
        return;
      }

      groups.push({
        id: slugify(entry.id || folder, `group-${index + 1}`),
        folder,
        name: String(entry.name || folder).trim(),
        predefinedLabel: String(entry.predefinedLabel || entry.label || "").trim()
      });
    });
  } else if (source && typeof source === "object") {
    Object.entries(source).forEach(([folder, value], index) => {
      const details = value && typeof value === "object" ? value : { predefinedLabel: value };
      const fallbackLabel = typeof value === "string" ? value : "";
      groups.push({
        id: slugify(details.id || folder, `group-${index + 1}`),
        folder,
        name: String(details.name || folder).trim(),
        predefinedLabel: String(details.predefinedLabel || details.label || fallbackLabel).trim()
      });
    });
  }

  if (groups.length === 0) {
    throw new Error("dataset.json must define at least one image folder.");
  }

  return groups;
}

async function listImages(dataFolder, groupFolder) {
  const absoluteGroupPath = path.join(dataFolder, groupFolder);
  let entries;
  try {
    entries = await fs.readdir(absoluteGroupPath, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  return entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .sort((a, b) => collator.compare(a.name, b.name))
    .map((entry) => {
      const absolutePath = path.join(absoluteGroupPath, entry.name);
      const relativePath = normalizePath(path.join(groupFolder, entry.name));

      return {
        name: entry.name,
        relativePath,
        filePath: absolutePath,
        url: pathToFileURL(absolutePath).href
      };
    });
}

function normalizePath(value) {
  return value.split(path.sep).join("/");
}

function slugify(value, fallback) {
  const slug = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || fallback;
}
