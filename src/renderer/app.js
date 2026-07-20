const api = window.medLabeller;

const state = {
  data: null,
  labels: [],
  labelGroups: [],
  results: { version: 1, items: {} },
  selectedGroupId: null,
  imageIndex: 0,
  viewMode: "single",
  zoom: 1,
  pan: { x: 0, y: 0 },
  selectedLabelIds: new Set(),
  invalidLabelGroupIds: new Set(),
  customLabel: "",
  description: "",
  saveTimer: null,
  saveStatus: "",
  editLabels: [],
  isPanning: false,
  panStart: null,
  flashTimer: null
};

const els = {};
const RESERVED_SHORTCUTS = new Set([
  "enter",
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
  "escape",
  "0",
  "+",
  "-",
  "="
]);

document.addEventListener("DOMContentLoaded", () => {
  cacheElements();
  bindEvents();

  if (!api) {
    els.selectFolderButton.disabled = true;
    els.launchStatus.textContent = "The desktop runtime is not available.";
  }
});

function cacheElements() {
  [
    "launcher",
    "workspace",
    "selectFolderButton",
    "launchStatus",
    "dataFolderPath",
    "enterShortcutAction",
    "settingsButton",
    "changeFolderButton",
    "groupBar",
    "previousImageButton",
    "nextImageButton",
    "imageCounter",
    "imageName",
    "singleViewButton",
    "gridViewButton",
    "listViewButton",
    "zoomOutButton",
    "zoomInButton",
    "zoomResetButton",
    "zoomValue",
    "singleView",
    "imageStage",
    "imageCanvas",
    "mainImage",
    "panXSlider",
    "panYSlider",
    "emptyImageMessage",
    "gridView",
    "listView",
    "feedbackPanel",
    "feedbackPrimary",
    "confirmPredefinedButton",
    "predefinedLabelText",
    "confirmStateBadge",
    "confirmKeyCue",
    "recordState",
    "saveStatus",
    "labelOptions",
    "customLabelInput",
    "descriptionInput",
    "clearButton",
    "submitButton",
    "submitKeyCue",
    "annotationFlash",
    "settingsModal",
    "closeSettingsButton",
    "labelEditor",
    "settingsError",
    "addLabelButton",
    "cancelSettingsButton",
    "saveSettingsButton"
  ].forEach((id) => {
    els[id] = document.getElementById(id);
  });
}

function bindEvents() {
  els.selectFolderButton.addEventListener("click", selectDataFolder);
  els.changeFolderButton.addEventListener("click", selectDataFolder);
  els.settingsButton.addEventListener("click", openSettings);
  els.previousImageButton.addEventListener("click", () => navigateImage(-1));
  els.nextImageButton.addEventListener("click", () => navigateImage(1));
  els.singleViewButton.addEventListener("click", () => setViewMode("single"));
  els.gridViewButton.addEventListener("click", () => setViewMode("grid"));
  els.listViewButton.addEventListener("click", () => setViewMode("list"));
  els.zoomOutButton.addEventListener("click", () => adjustZoom(-0.15));
  els.zoomInButton.addEventListener("click", () => adjustZoom(0.15));
  els.zoomResetButton.addEventListener("click", () => resetZoom());
  els.confirmPredefinedButton.addEventListener("click", () => confirmCurrent(true));
  els.submitButton.addEventListener("click", () => submitCurrent(true));
  els.clearButton.addEventListener("click", clearCurrent);
  els.labelOptions.addEventListener("click", handleLabelClick);
  els.customLabelInput.addEventListener("input", handleTextInput);
  els.descriptionInput.addEventListener("input", handleTextInput);
  els.imageCanvas.addEventListener("wheel", handleWheel, { passive: false });
  els.imageCanvas.addEventListener("pointerdown", startPan);
  els.imageCanvas.addEventListener("pointermove", movePan);
  els.imageCanvas.addEventListener("pointerup", stopPan);
  els.imageCanvas.addEventListener("pointercancel", stopPan);
  els.mainImage.addEventListener("load", () => {
    resetZoom();
  });
  els.panXSlider.addEventListener("input", syncPanFromSliders);
  els.panYSlider.addEventListener("input", syncPanFromSliders);
  window.addEventListener("resize", () => applyImageTransform());
  els.closeSettingsButton.addEventListener("click", closeSettings);
  els.cancelSettingsButton.addEventListener("click", closeSettings);
  els.addLabelButton.addEventListener("click", addEditLabel);
  els.saveSettingsButton.addEventListener("click", saveSettings);
  els.labelEditor.addEventListener("click", handleLabelEditorClick);
  window.addEventListener("keydown", handleKeydown, true);
}

async function selectDataFolder() {
  if (!api) {
    return;
  }

  setLaunchStatus("");
  const response = await api.selectDataFolder();
  if (!response.ok) {
    setLaunchStatus(response.error);
    return;
  }
  if (response.canceled) {
    return;
  }

  openWorkspace(response);
}

async function reloadDataFolder() {
  if (!state.data) {
    return;
  }

  setSaveStatus("Reloading");
  const response = await api.reloadDataFolder(state.data.folderPath);
  if (!response.ok) {
    setSaveStatus(response.error, true);
    return;
  }

  openWorkspace(response);
}

function openWorkspace(data) {
  state.data = data;
  const incomingLabels = data.labels || [];
  state.labelGroups =
    data.labelGroups && data.labelGroups.length > 0
      ? data.labelGroups
      : createFallbackLabelGroups(incomingLabels);
  state.labels = state.labelGroups.flatMap((labelGroup) => labelGroup.labels || []);
  state.results = normalizeResults(data.results);
  state.selectedGroupId = data.groups && data.groups.length > 0 ? data.groups[0].id : null;
  state.imageIndex = 0;
  state.viewMode = "single";
  resetFormState();
  resetZoom();

  els.launcher.classList.add("hidden");
  els.workspace.classList.remove("hidden");
  els.dataFolderPath.textContent = data.folderPath;
  focusKeyboardSurface();

  loadCurrentRecord();
  renderAll();
}

function normalizeResults(results) {
  return {
    version: 1,
    updatedAt: results && results.updatedAt ? results.updatedAt : null,
    items: results && results.items ? results.items : {}
  };
}

function renderAll() {
  renderGroups();
  renderImageToolbar();
  renderViewMode();
  renderSingleImage();
  renderGrid();
  renderList();
  renderLabels();
  renderFeedbackState();
  applyImageTransform();
}

function renderGroups() {
  const fragment = document.createDocumentFragment();

  state.data.groups.forEach((group) => {
    const progress = getGroupProgress(group);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `group-tab${group.id === state.selectedGroupId ? " active" : ""}`;
    button.dataset.groupId = group.id;
    button.innerHTML = `
      <strong></strong>
      <span></span>
    `;
    button.querySelector("strong").textContent = group.name || group.folder;
    const predefined = state.data.confirmPredefinedLabel
      ? `${group.predefinedLabel || "No predefined label"} | `
      : "";
    button.querySelector("span").textContent = `${predefined}${progress.done}/${progress.total} completed`;
    button.addEventListener("click", () => selectGroup(group.id));
    fragment.appendChild(button);
  });

  els.groupBar.replaceChildren(fragment);
}

function renderImageToolbar() {
  const group = getCurrentGroup();
  const image = getCurrentImage();
  const total = group ? group.images.length : 0;

  els.imageCounter.textContent = total > 0 ? `${state.imageIndex + 1} / ${total}` : "0 / 0";
  els.imageName.textContent = image ? image.name : "";
  els.previousImageButton.disabled = total === 0 || state.imageIndex <= 0;
  els.nextImageButton.disabled = total === 0 || state.imageIndex >= total - 1;
}

function renderViewMode() {
  [
    [els.singleViewButton, "single"],
    [els.gridViewButton, "grid"],
    [els.listViewButton, "list"]
  ].forEach(([button, mode]) => {
    button.classList.toggle("active", state.viewMode === mode);
  });

  els.singleView.classList.toggle("hidden", state.viewMode !== "single");
  els.gridView.classList.toggle("hidden", state.viewMode !== "grid");
  els.listView.classList.toggle("hidden", state.viewMode !== "list");
}

function renderSingleImage() {
  const image = getCurrentImage();
  els.emptyImageMessage.classList.toggle("hidden", Boolean(image));

  if (!image) {
    els.mainImage.removeAttribute("src");
    els.mainImage.alt = "";
    return;
  }

  if (els.mainImage.dataset.path !== image.relativePath) {
    els.mainImage.dataset.path = image.relativePath;
    els.mainImage.src = image.url;
    els.mainImage.alt = image.name;
  }
}

function renderGrid() {
  const group = getCurrentGroup();
  const fragment = document.createDocumentFragment();

  if (!group) {
    els.gridView.replaceChildren();
    return;
  }

  group.images.forEach((image, index) => {
    const status = getImageStatus(image);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `thumbnail-card${index === state.imageIndex ? " active" : ""}`;
    button.innerHTML = `
      <img loading="lazy" alt="" />
      <span class="thumbnail-meta">
        <span class="status-dot"></span>
        <span></span>
      </span>
    `;
    button.querySelector("img").src = image.url;
    button.querySelector("img").alt = image.name;
    if (status) {
      button.querySelector(".status-dot").classList.add(status);
    }
    button.querySelector(".thumbnail-meta span:last-child").textContent = image.name;
    button.addEventListener("click", () => selectImage(index, "single"));
    fragment.appendChild(button);
  });

  els.gridView.replaceChildren(fragment);
}

function renderList() {
  const group = getCurrentGroup();
  const fragment = document.createDocumentFragment();

  if (!group) {
    els.listView.replaceChildren();
    return;
  }

  group.images.forEach((image, index) => {
    const status = getImageStatus(image);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `image-row${index === state.imageIndex ? " active" : ""}`;
    button.innerHTML = `
      <span class="status-dot"></span>
      <span></span>
      <small></small>
    `;
    if (status) {
      button.querySelector(".status-dot").classList.add(status);
    }
    button.querySelector("span:nth-child(2)").textContent = image.name;
    button.querySelector("small").textContent = status === "done" ? "Submitted" : status === "draft" ? "Draft" : "";
    button.addEventListener("click", () => selectImage(index, "single"));
    fragment.appendChild(button);
  });

  els.listView.replaceChildren(fragment);
}

function renderLabels() {
  const fragment = document.createDocumentFragment();

  if (state.labels.length === 0) {
    const empty = document.createElement("div");
    empty.className = "label-empty";
    empty.textContent = "No labels loaded. / 未加载标签，请检查 dataset.json。";
    fragment.appendChild(empty);
    els.labelOptions.replaceChildren(fragment);
    return;
  }

  state.labelGroups.forEach((labelGroup) => {
    const section = document.createElement("section");
    const invalid = state.invalidLabelGroupIds.has(labelGroup.id);
    section.className = `label-group${invalid ? " invalid" : ""}`;
    section.dataset.labelGroupId = labelGroup.id;
    section.setAttribute("aria-invalid", invalid ? "true" : "false");

    const header = document.createElement("header");
    header.className = "label-group-header";

    const name = document.createElement("h3");
    name.textContent = labelGroup.name;

    const rules = document.createElement("span");
    rules.className = "label-group-rules";
    rules.textContent = `${labelGroup.required ? "Required / 必填" : "Optional / 可选"} · ${
      labelGroup.selection === "single" ? "Single / 单选" : "Multiple / 多选"
    }`;
    header.append(name, rules);

    const options = document.createElement("div");
    options.className = "label-group-options";

    labelGroup.labels.forEach((label) => {
      const button = document.createElement("button");
      const shortcutCount = countShortcutUsers(label.shortcut);
      const selected = state.selectedLabelIds.has(label.id);
      button.type = "button";
      button.className = `label-chip${selected ? " active" : ""}`;
      button.dataset.labelId = label.id;
      button.setAttribute("aria-pressed", selected ? "true" : "false");
      button.title =
        shortcutCount > 1
          ? `Shortcut ${label.shortcut.toUpperCase()} is shared; press repeatedly to cycle. / 快捷键 ${label.shortcut.toUpperCase()} 重复使用，连续按可切换。`
          : `Shortcut ${label.shortcut || "-"} / 快捷键 ${label.shortcut || "-"}`;

      const shortcut = document.createElement("span");
      shortcut.className = "shortcut";
      shortcut.textContent = label.shortcut || "-";

      const labelName = document.createElement("span");
      labelName.className = "label-name";
      labelName.textContent = label.name;

      button.append(shortcut, labelName);
      options.appendChild(button);
    });

    section.append(header, options);
    fragment.appendChild(section);
  });

  els.labelOptions.replaceChildren(fragment);
}

function countShortcutUsers(shortcut) {
  if (!shortcut) {
    return 0;
  }

  const key = shortcut.toLowerCase();
  return state.labels.filter((label) => label.shortcut && label.shortcut.toLowerCase() === key).length;
}

function renderFeedbackState() {
  const group = getCurrentGroup();
  const image = getCurrentImage();
  const record = image ? state.results.items[image.relativePath] : null;
  const showConfirmation = Boolean(state.data && state.data.confirmPredefinedLabel);
  const hasCorrection = hasCorrectionInput();
  const confirmed =
    showConfirmation &&
    record &&
    record.decision === "confirmed" &&
    !hasCorrection &&
    state.selectedLabelIds.size === 0 &&
    !state.customLabel.trim() &&
    !state.description.trim();

  els.predefinedLabelText.textContent = group && group.predefinedLabel ? group.predefinedLabel : "predefined label";
  els.confirmStateBadge.textContent = confirmed ? "Confirmed / 已确认" : "Not confirmed / 未确认";
  els.customLabelInput.value = state.customLabel;
  els.descriptionInput.value = state.description;
  els.enterShortcutAction.textContent = showConfirmation
    ? "Confirm or submit / 确认或提交"
    : "Submit / 提交";
  els.feedbackPanel.classList.toggle("no-confirmation", !showConfirmation);
  els.feedbackPrimary.classList.toggle("hidden", !showConfirmation);
  els.confirmPredefinedButton.classList.toggle("hidden", !showConfirmation);
  els.confirmPredefinedButton.disabled = !image;
  els.confirmPredefinedButton.classList.toggle("active", Boolean(confirmed));
  els.submitButton.disabled = !image;
  els.clearButton.disabled =
    !image || (!record && !hasCorrectionInput() && state.invalidLabelGroupIds.size === 0);
  els.confirmKeyCue.classList.toggle("hidden", !showConfirmation || hasCorrection || !image);
  els.submitKeyCue.classList.toggle("hidden", (showConfirmation && !hasCorrection) || !image);

  if (!image) {
    els.recordState.textContent = "No image";
  } else if (!record) {
    els.recordState.textContent = "No record";
  } else if (record.decision === "confirmed") {
    els.recordState.textContent = "Predefined label confirmed";
  } else if (record.decision === "corrected") {
    els.recordState.textContent = "Correction submitted";
  } else if (record.decision === "labelled") {
    els.recordState.textContent = "Labels submitted";
  } else {
    els.recordState.textContent = "Draft";
  }
}

function hasCorrectionInput() {
  return (
    state.selectedLabelIds.size > 0 ||
    state.customLabel.trim().length > 0 ||
    state.description.trim().length > 0
  );
}

function createFallbackLabelGroups(labels) {
  if (!labels || labels.length === 0) {
    return [];
  }

  return [
    {
      id: "labels",
      name: "Labels / 标签",
      required: false,
      selection: "multiple",
      labels: labels.map((label) => ({
        ...label,
        groupId: "labels",
        groupName: "Labels / 标签"
      }))
    }
  ];
}

function getLabelGroup(groupId) {
  return state.labelGroups.find((labelGroup) => labelGroup.id === groupId) || null;
}

function hasGroupSelection(labelGroup) {
  return labelGroup.labels.some((label) => state.selectedLabelIds.has(label.id));
}

function getMissingRequiredLabelGroups() {
  return state.labelGroups.filter((labelGroup) => labelGroup.required && !hasGroupSelection(labelGroup));
}

function selectGroup(groupId) {
  if (groupId === state.selectedGroupId) {
    return;
  }

  state.selectedGroupId = groupId;
  state.imageIndex = 0;
  state.viewMode = "single";
  resetZoom();
  loadCurrentRecord();
  focusKeyboardSurface();
  renderAll();
}

function selectImage(index, mode) {
  const group = getCurrentGroup();
  if (!group || group.images.length === 0) {
    return;
  }

  state.imageIndex = Math.max(0, Math.min(index, group.images.length - 1));
  if (mode) {
    state.viewMode = mode;
  }
  resetZoom();
  loadCurrentRecord();
  focusKeyboardSurface();
  renderAll();
}

function focusKeyboardSurface() {
  if (!els.workspace || els.workspace.classList.contains("hidden")) {
    return;
  }

  window.requestAnimationFrame(() => {
    els.workspace.focus({ preventScroll: true });
  });
}

function navigateImage(direction) {
  const group = getCurrentGroup();
  if (!group || group.images.length === 0) {
    return;
  }

  selectImage(state.imageIndex + direction);
}

function setViewMode(mode) {
  state.viewMode = mode;
  renderAll();
}

function getCurrentGroup() {
  if (!state.data) {
    return null;
  }

  return state.data.groups.find((group) => group.id === state.selectedGroupId) || state.data.groups[0] || null;
}

function getCurrentImage() {
  const group = getCurrentGroup();
  if (!group || group.images.length === 0) {
    return null;
  }

  return group.images[Math.max(0, Math.min(state.imageIndex, group.images.length - 1))];
}

function getGroupProgress(group) {
  const total = group.images.length;
  const done = group.images.filter((image) => {
    const record = state.results.items[image.relativePath];
    return record && ["confirmed", "corrected", "labelled"].includes(record.decision);
  }).length;

  return { done, total };
}

function getImageStatus(image) {
  const record = state.results.items[image.relativePath];
  if (!record) {
    return "";
  }
  if (["confirmed", "corrected", "labelled"].includes(record.decision)) {
    return "done";
  }
  return "draft";
}

function loadCurrentRecord() {
  const image = getCurrentImage();
  const record = image ? state.results.items[image.relativePath] : null;

  if (!record) {
    resetFormState();
    return;
  }

  state.selectedLabelIds = new Set(mapRecordLabelsToIds(record));
  state.invalidLabelGroupIds = new Set();
  state.customLabel = record.customLabel || "";
  state.description = record.description || "";
}

function resetFormState() {
  state.selectedLabelIds = new Set();
  state.invalidLabelGroupIds = new Set();
  state.customLabel = "";
  state.description = "";
}

function mapRecordLabelsToIds(record) {
  const ids = Array.isArray(record.selectedLabelIds) ? record.selectedLabelIds : [];
  const names = Array.isArray(record.selectedLabels) ? record.selectedLabels : [];
  const resolved = new Set();

  ids.forEach((id) => {
    if (state.labels.some((label) => label.id === id)) {
      resolved.add(id);
    }
  });

  names.forEach((name) => {
    const label = state.labels.find((candidate) => candidate.name === name);
    if (label) {
      resolved.add(label.id);
    }
  });

  return Array.from(resolved);
}

function handleLabelClick(event) {
  const button = event.target.closest("[data-label-id]");
  if (!button) {
    return;
  }

  toggleLabel(button.dataset.labelId);
}

function toggleLabel(labelId) {
  if (!getCurrentImage()) {
    return false;
  }

  const label = state.labels.find((candidate) => candidate.id === labelId);
  const labelGroup = label ? getLabelGroup(label.groupId) : null;
  if (!label || !labelGroup) {
    return false;
  }

  if (state.selectedLabelIds.has(labelId)) {
    state.selectedLabelIds.delete(labelId);
  } else {
    if (labelGroup.selection === "single") {
      labelGroup.labels.forEach((candidate) => state.selectedLabelIds.delete(candidate.id));
    }
    state.selectedLabelIds.add(labelId);
  }

  if (hasGroupSelection(labelGroup)) {
    state.invalidLabelGroupIds.delete(labelGroup.id);
  }

  renderLabels();
  renderFeedbackState();
  saveDraft();
  return true;
}

function handleTextInput() {
  state.customLabel = els.customLabelInput.value;
  state.description = els.descriptionInput.value;
  saveDraft();
}

function buildRecord(decision) {
  const group = getCurrentGroup();
  const image = getCurrentImage();
  const selectedLabelIds = Array.from(state.selectedLabelIds);
  const selectedLabels = selectedLabelIds
    .map((id) => state.labels.find((label) => label.id === id))
    .filter(Boolean)
    .map((label) => label.name);
  const selectedLabelGroups = state.labelGroups
    .map((labelGroup) => {
      const labels = labelGroup.labels.filter((label) => state.selectedLabelIds.has(label.id));
      return {
        groupId: labelGroup.id,
        groupName: labelGroup.name,
        labelIds: labels.map((label) => label.id),
        labels: labels.map((label) => label.name)
      };
    })
    .filter((selection) => selection.labelIds.length > 0);
  const existing = state.results.items[image.relativePath] || {};
  const now = new Date().toISOString();
  const hasCorrection =
    selectedLabelIds.length > 0 || state.customLabel.trim().length > 0 || state.description.trim().length > 0;
  const finalDecision =
    decision === "final"
      ? state.data.confirmPredefinedLabel
        ? hasCorrection
          ? "corrected"
          : "confirmed"
        : "labelled"
      : "draft";

  return {
    imagePath: image.relativePath,
    imageName: image.name,
    groupId: group.id,
    groupFolder: group.folder,
    predefinedLabel: group.predefinedLabel || "",
    decision: finalDecision,
    selectedLabelIds,
    selectedLabels,
    selectedLabelGroups,
    customLabel: state.customLabel.trim(),
    description: state.description.trim(),
    updatedAt: now,
    submittedAt: decision === "final" ? now : existing.submittedAt || null
  };
}

function saveDraft() {
  const image = getCurrentImage();
  if (!image) {
    return;
  }

  state.results.items[image.relativePath] = buildRecord("draft");
  renderFeedbackState();
  scheduleSaveResults();
}

async function confirmCurrent(advance) {
  resetFormState();
  await submitCurrent(advance, { confirm: true });
}

async function submitCurrent(advance, options = {}) {
  const image = getCurrentImage();
  if (!image) {
    return false;
  }

  const confirmingPredefined =
    Boolean(state.data.confirmPredefinedLabel) && (options.confirm === true || !hasCorrectionInput());
  if (!confirmingPredefined) {
    const missingGroups = getMissingRequiredLabelGroups();
    if (missingGroups.length > 0) {
      state.invalidLabelGroupIds = new Set(missingGroups.map((labelGroup) => labelGroup.id));
      renderLabels();
      showFeedbackMessage(
        `Required: ${missingGroups.map((labelGroup) => labelGroup.name).join(", ")} / 请完成必填项`,
        true
      );
      const firstInvalid = els.labelOptions.querySelector(".label-group.invalid");
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return false;
    }
  }

  state.invalidLabelGroupIds = new Set();

  const finalRecord = buildRecord("final");
  state.results.items[image.relativePath] = finalRecord;
  renderAll();

  const saved = await saveResultsNow();
  if (saved && advance) {
    playAnnotationFeedback(finalRecord.decision);
    moveToNextAfterSubmit();
  }
  return saved;
}

async function clearCurrent() {
  const image = getCurrentImage();
  if (!image) {
    return;
  }

  if (
    !state.results.items[image.relativePath] &&
    !hasCorrectionInput() &&
    state.invalidLabelGroupIds.size === 0
  ) {
    return;
  }

  delete state.results.items[image.relativePath];
  resetFormState();
  renderAll();
  await saveResultsNow();
}

function moveToNextAfterSubmit() {
  const group = getCurrentGroup();
  if (!group || group.images.length === 0) {
    return;
  }

  if (state.imageIndex < group.images.length - 1) {
    selectImage(state.imageIndex + 1);
  } else {
    renderAll();
  }
}

function playAnnotationFeedback(decision) {
  const message =
    decision === "confirmed"
      ? "Label confirmed / 标签已确认"
      : decision === "labelled"
        ? "Labels submitted / 标签已提交"
        : "Correction submitted / 修正已提交";
  const target = decision === "confirmed" ? els.confirmPredefinedButton : els.submitButton;

  target.classList.remove("annotated-pulse");
  void target.offsetWidth;
  target.classList.add("annotated-pulse");

  showFeedbackMessage(message, false);
}

function showFeedbackMessage(message, isError) {
  window.clearTimeout(state.flashTimer);
  els.annotationFlash.textContent = message;
  els.annotationFlash.classList.toggle("error", Boolean(isError));
  els.annotationFlash.classList.remove("show");
  void els.annotationFlash.offsetWidth;
  els.annotationFlash.classList.add("show");
  state.flashTimer = window.setTimeout(() => {
    els.annotationFlash.classList.remove("show");
  }, 900);
}

function scheduleSaveResults() {
  window.clearTimeout(state.saveTimer);
  setSaveStatus("Saving");
  state.saveTimer = window.setTimeout(() => {
    saveResultsNow();
  }, 350);
}

async function saveResultsNow() {
  if (!state.data) {
    return false;
  }

  window.clearTimeout(state.saveTimer);
  state.saveTimer = null;
  setSaveStatus("Saving");

  const response = await api.saveResults(state.data.folderPath, state.results);
  if (!response.ok) {
    setSaveStatus(response.error, true);
    return false;
  }

  state.results = normalizeResults(response.results);
  setSaveStatus("Saved");
  renderGroups();
  renderGrid();
  renderList();
  renderFeedbackState();
  return true;
}

function setSaveStatus(message, isError) {
  state.saveStatus = message || "";
  els.saveStatus.textContent = state.saveStatus;
  els.saveStatus.classList.toggle("error", Boolean(isError));
}

function setLaunchStatus(message) {
  els.launchStatus.textContent = message || "";
}

function adjustZoom(delta) {
  setZoom(state.zoom + delta);
}

function setZoom(value) {
  state.zoom = Math.max(0.2, Math.min(6, value));
  applyImageTransform();
}

function resetZoom() {
  state.zoom = 1;
  state.pan = { x: 0, y: 0 };
  applyImageTransform();
}

function applyImageTransform() {
  if (!els.mainImage) {
    return;
  }

  const metrics = fitImageToCanvas();
  const bounds = getPanBounds(metrics);
  state.pan = {
    x: clamp(state.pan.x, -bounds.x, bounds.x),
    y: clamp(state.pan.y, -bounds.y, bounds.y)
  };
  els.mainImage.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
  els.zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
  updatePanSliders(bounds);
}

function syncPanFromSliders() {
  const bounds = getPanBounds();
  setPan((Number(els.panXSlider.value) / 100) * bounds.x, (Number(els.panYSlider.value) / 100) * bounds.y);
}

function setPan(x, y) {
  const bounds = getPanBounds();
  state.pan = {
    x: clamp(x, -bounds.x, bounds.x),
    y: clamp(y, -bounds.y, bounds.y)
  };
  els.mainImage.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
  updatePanSliders(bounds);
}

function fitImageToCanvas() {
  if (!els.imageCanvas || !getCurrentImage()) {
    return { canvasWidth: 0, canvasHeight: 0, imageWidth: 0, imageHeight: 0 };
  }

  const rect = els.imageCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return { canvasWidth: 0, canvasHeight: 0, imageWidth: 0, imageHeight: 0 };
  }

  const naturalWidth = els.mainImage.naturalWidth || rect.width;
  const naturalHeight = els.mainImage.naturalHeight || rect.height;
  const fitScale = Math.min(rect.width / naturalWidth, rect.height / naturalHeight);
  const imageWidth = Math.max(1, Math.floor(naturalWidth * fitScale));
  const imageHeight = Math.max(1, Math.floor(naturalHeight * fitScale));

  els.mainImage.style.width = `${imageWidth}px`;
  els.mainImage.style.height = `${imageHeight}px`;

  return {
    canvasWidth: rect.width,
    canvasHeight: rect.height,
    imageWidth,
    imageHeight
  };
}

function getPanBounds(metrics) {
  const details = metrics || fitImageToCanvas();

  return {
    x: Math.max(0, Math.round((details.imageWidth * state.zoom - details.canvasWidth) / 2)),
    y: Math.max(0, Math.round((details.imageHeight * state.zoom - details.canvasHeight) / 2))
  };
}

function updatePanSliders(bounds) {
  updatePanSlider(els.panXSlider, bounds.x, state.pan.x);
  updatePanSlider(els.panYSlider, bounds.y, state.pan.y);
}

function updatePanSlider(slider, bound, value) {
  if (!slider) {
    return;
  }

  slider.min = "-100";
  slider.max = "100";
  slider.value = bound === 0 ? "0" : String(Math.round((clamp(value, -bound, bound) / bound) * 100));
  slider.disabled = bound === 0;
}

function clamp(value, min, max) {
  if (min > max) {
    return 0;
  }

  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0));
}

function handleWheel(event) {
  if (state.viewMode !== "single" || !getCurrentImage()) {
    return;
  }

  event.preventDefault();
  adjustZoom(event.deltaY < 0 ? 0.12 : -0.12);
}

function startPan(event) {
  if (state.viewMode !== "single" || !getCurrentImage()) {
    return;
  }

  if (event.target.closest(".pan-slider")) {
    return;
  }

  state.isPanning = true;
  state.panStart = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    panX: state.pan.x,
    panY: state.pan.y
  };
  els.imageCanvas.classList.add("panning");
  els.imageCanvas.setPointerCapture(event.pointerId);
}

function movePan(event) {
  if (!state.isPanning || !state.panStart || event.pointerId !== state.panStart.pointerId) {
    return;
  }

  setPan(
    state.panStart.panX + event.clientX - state.panStart.x,
    state.panStart.panY + event.clientY - state.panStart.y
  );
}

function stopPan(event) {
  if (!state.isPanning) {
    return;
  }

  if (state.panStart && event.pointerId === state.panStart.pointerId) {
    try {
      els.imageCanvas.releasePointerCapture(event.pointerId);
    } catch {
      // The pointer may already be released by the browser.
    }
  }

  state.isPanning = false;
  state.panStart = null;
  els.imageCanvas.classList.remove("panning");
}

function handleKeydown(event) {
  const key = event.key;
  const lowerKey = key.toLowerCase();
  const typing = isTypingElement(event.target);
  const modalOpen = !els.settingsModal.classList.contains("hidden");

  if (modalOpen) {
    if (lowerKey === "escape") {
      closeSettings();
    }
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (lowerKey === "enter") {
    event.preventDefault();
    submitCurrent(true);
    return;
  }

  if (typing) {
    return;
  }

  if (lowerKey === "backspace") {
    event.preventDefault();
    clearCurrent();
    return;
  }

  if (lowerKey === "arrowleft") {
    event.preventDefault();
    navigateImage(-1);
    return;
  }

  if (lowerKey === "arrowright") {
    event.preventDefault();
    navigateImage(1);
    return;
  }

  if (activateShortcut(lowerKey)) {
    event.preventDefault();
    return;
  }

  if (key === "+" || key === "=") {
    event.preventDefault();
    adjustZoom(0.15);
  } else if (key === "-") {
    event.preventDefault();
    adjustZoom(-0.15);
  } else if (key === "0") {
    event.preventDefault();
    resetZoom();
  }
}

function activateShortcut(shortcutKey) {
  if (!shortcutKey || shortcutKey.length !== 1 || !getCurrentImage()) {
    return false;
  }

  const matchingLabels = state.labels.filter(
    (label) => label.shortcut && label.shortcut.toLowerCase() === shortcutKey
  );

  if (matchingLabels.length === 0) {
    return false;
  }

  if (matchingLabels.length === 1) {
    return toggleLabel(matchingLabels[0].id);
  }

  const selectedIndex = matchingLabels.findIndex((label) => state.selectedLabelIds.has(label.id));
  matchingLabels.forEach((label) => state.selectedLabelIds.delete(label.id));

  if (selectedIndex < matchingLabels.length - 1) {
    const nextLabel = matchingLabels[selectedIndex + 1];
    const labelGroup = getLabelGroup(nextLabel.groupId);
    if (labelGroup && labelGroup.selection === "single") {
      labelGroup.labels.forEach((label) => state.selectedLabelIds.delete(label.id));
    }
    state.selectedLabelIds.add(nextLabel.id);
    if (labelGroup) {
      state.invalidLabelGroupIds.delete(labelGroup.id);
    }
  }

  renderLabels();
  renderFeedbackState();
  saveDraft();
  return true;
}

function isTypingElement(target) {
  if (!target) {
    return false;
  }

  const tagName = target.tagName ? target.tagName.toLowerCase() : "";
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

function openSettings() {
  state.editLabels = state.labels.map((label) => ({ ...label }));
  els.settingsError.textContent = "";
  renderLabelEditor();
  els.settingsModal.classList.remove("hidden");
}

function closeSettings() {
  els.settingsModal.classList.add("hidden");
  els.settingsError.textContent = "";
}

function renderLabelEditor() {
  const fragment = document.createDocumentFragment();
  const header = document.createElement("div");
  header.className = "label-editor-header";
  header.innerHTML = "<span>Name</span><span>Group</span><span>Shortcut</span><span></span>";
  fragment.appendChild(header);

  state.editLabels.forEach((label, index) => {
    const row = document.createElement("div");
    row.className = "label-editor-row";
    row.dataset.index = String(index);
    row.innerHTML = `
      <input data-field="name" type="text" autocomplete="off" />
      <select data-field="group" aria-label="Label group"></select>
      <input data-field="shortcut" type="text" maxlength="1" autocomplete="off" />
      <button class="icon-button" data-remove-label type="button" title="Remove" aria-label="Remove">x</button>
    `;
    row.querySelector('[data-field="name"]').value = label.name;
    const groupSelect = row.querySelector('[data-field="group"]');
    state.labelGroups.forEach((labelGroup) => {
      const option = document.createElement("option");
      option.value = labelGroup.id;
      option.textContent = labelGroup.name;
      groupSelect.appendChild(option);
    });
    groupSelect.value = label.groupId || state.labelGroups[0]?.id || "";
    row.querySelector('[data-field="shortcut"]').value = label.shortcut || "";
    fragment.appendChild(row);
  });

  els.labelEditor.replaceChildren(fragment);
}

function handleLabelEditorClick(event) {
  const removeButton = event.target.closest("[data-remove-label]");
  if (!removeButton) {
    return;
  }

  const row = removeButton.closest("[data-index]");
  const index = Number(row.dataset.index);
  state.editLabels.splice(index, 1);
  renderLabelEditor();
}

function addEditLabel() {
  const firstGroup = state.labelGroups[0];
  state.editLabels.push({
    id: "",
    name: "",
    shortcut: nextAvailableShortcut(),
    groupId: firstGroup ? firstGroup.id : "",
    groupName: firstGroup ? firstGroup.name : ""
  });
  renderLabelEditor();
  const rows = els.labelEditor.querySelectorAll(".label-editor-row");
  const lastInput = rows[rows.length - 1].querySelector('[data-field="name"]');
  lastInput.focus();
}

async function saveSettings() {
  const labels = collectEditedLabels();
  if (!labels) {
    return;
  }

  const labelGroups = state.labelGroups.map((labelGroup) => ({
    id: labelGroup.id,
    name: labelGroup.name,
    required: labelGroup.required,
    selection: labelGroup.selection,
    labels: labels.filter((label) => label.groupId === labelGroup.id)
  }));
  const emptyGroup = labelGroups.find((labelGroup) => labelGroup.labels.length === 0);
  if (emptyGroup) {
    els.settingsError.textContent = `Label group "${emptyGroup.name}" needs at least one label.`;
    return;
  }

  const response = await api.saveSettings(state.data.folderPath, { labelGroups });
  if (!response.ok) {
    els.settingsError.textContent = response.error;
    return;
  }

  state.labels = response.settings.labels;
  state.labelGroups = response.settings.labelGroups;
  state.data.labels = response.settings.labels;
  state.data.labelGroups = response.settings.labelGroups;
  state.selectedLabelIds = new Set(Array.from(state.selectedLabelIds).filter((id) => state.labels.some((label) => label.id === id)));
  closeSettings();
  loadCurrentRecord();
  renderAll();
}

function collectEditedLabels() {
  const rows = Array.from(els.labelEditor.querySelectorAll(".label-editor-row"));
  const usedNames = new Set();
  const usedIds = new Set();
  const labels = [];

  els.settingsError.textContent = "";

  for (const [index, row] of rows.entries()) {
    const existing = state.editLabels[index] || {};
    const name = row.querySelector('[data-field="name"]').value.trim();
    const groupId = row.querySelector('[data-field="group"]').value;
    const labelGroup = state.labelGroups.find((candidate) => candidate.id === groupId);
    const shortcut = row.querySelector('[data-field="shortcut"]').value.trim().slice(0, 1);

    if (!name) {
      els.settingsError.textContent = "Each label needs a name.";
      return null;
    }

    if (!labelGroup) {
      els.settingsError.textContent = "Each label needs a valid group.";
      return null;
    }

    const nameKey = name.toLowerCase();
    if (usedNames.has(nameKey)) {
      els.settingsError.textContent = "Label names must be unique.";
      return null;
    }
    usedNames.add(nameKey);

    const shortcutKey = shortcut.toLowerCase();
    if (shortcutKey && RESERVED_SHORTCUTS.has(shortcutKey)) {
      els.settingsError.textContent = "That shortcut is reserved.";
      return null;
    }

    const baseId = existing.id || slugify(name, `label-${index + 1}`);
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    labels.push({
      id,
      name,
      shortcut,
      category: labelGroup.name,
      groupId: labelGroup.id,
      groupName: labelGroup.name
    });
  }

  if (labels.length === 0) {
    els.settingsError.textContent = "At least one label is required.";
    return null;
  }

  return labels;
}

function nextAvailableShortcut() {
  const candidates = "1234567890abcdefghijklmnopqrstuvwxyz".split("");
  const used = new Set(state.editLabels.map((label) => (label.shortcut || "").toLowerCase()).filter(Boolean));
  return candidates.find((candidate) => !used.has(candidate)) || "";
}

function slugify(value, fallback) {
  const slug = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || fallback;
}
