# MedLabeller

MedLabeller is an install-free desktop app for medical image feedback on Windows and macOS.

## Run locally

```powershell
npm.cmd install
npm.cmd start
```

The first screen asks for a data folder. Keep patient images and local test folders outside git; the local `sample-data/` folder is ignored and is not published.

## Data folder layout

Each data folder needs a `dataset.json` file and one image subfolder per group:

```text
data-folder/
  dataset.json
  normal-cases/
    image-001.png
  pneumonia-cases/
    image-002.jpg
```

`dataset.json` defines the image folders and label groups. Each group can be required or optional and can allow either one or multiple selections. Flat `labels` lists from older datasets remain supported as one optional multi-select group.

```json
{
  "version": 1,
  "labelGroups": [
    {
      "id": "image-quality",
      "name": "图像质量",
      "required": true,
      "selection": "single",
      "labels": [
        { "name": "Gradable / 可分级", "shortcut": "q" },
        { "name": "Ungradable / 不可分级", "shortcut": "u" }
      ]
    },
    {
      "id": "disease-classification",
      "name": "疾病分类",
      "required": true,
      "selection": "multiple",
      "labels": [
        { "name": "正常", "shortcut": "n" },
        { "name": "眼底疾病", "shortcut": "f" },
        { "name": "青光眼", "shortcut": "g" },
        { "name": "屈光间质混浊", "shortcut": "o" },
        { "name": "不确定", "shortcut": "x" }
      ]
    },
    {
      "id": "referral",
      "name": "是否需要转诊",
      "required": true,
      "selection": "single",
      "labels": [
        { "name": "急诊转诊", "shortcut": "1" },
        { "name": "常规转诊", "shortcut": "2" },
        { "name": "不转诊", "shortcut": "3" }
      ]
    }
  ],
  "folders": [
    { "folder": "黄斑前膜", "name": "黄斑前膜" },
    { "folder": "黄斑裂孔", "name": "黄斑裂孔" }
  ]
}
```

The confirmation button is hidden by default. Add `"confirmPredefinedLabel": true` at the top level only for datasets that need predefined-label confirmation. In that mode, each folder can specify `predefinedLabel`.

MedLabeller writes feedback to `medlabeller-results.json` and customized labels/shortcuts to `medlabeller-settings.json` inside the selected data folder.

## Keyboard

- `Enter`: validate required groups, submit, and move to the next image. In confirmation mode, it confirms the predefined label when no correction is selected.
- `Backspace`: clear the current image feedback.
- `Left` / `Right`: previous or next image.
- Label shortcuts such as `q`, `n`, `1`: select labels while enforcing each group’s single/multiple rule.
- `+` / `-` / `0`: zoom in, zoom out, fit full image.
- After zooming, drag the image or use the horizontal and vertical sliders to inspect different areas.
- `Confirm Label`: shown only when `confirmPredefinedLabel` is enabled.

## Package

```powershell
npm.cmd run dist
```

Windows builds produce a portable executable. macOS builds produce a zip package.

GitHub Actions builds and launch-tests a Windows portable package and a macOS Universal zip on every push to `main`. macOS packages are built on a pinned macOS 15 runner and declare macOS 12.0 as the minimum supported version.

Pushing a version tag such as `v0.1.1` creates a separate prerelease whose tag must match the version in `package.json`. Existing versioned releases are never deleted, force-moved, or overwritten.
