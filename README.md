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

`dataset.json` maps each image folder to its predefined label and defines the selectable label list. Put labels directly in one list; each label item has a `name` and `shortcut`.

```json
{
  "version": 1,
  "labels": [
    { "name": "白内障", "shortcut": "b" },
    { "name": "青光眼", "shortcut": "g" },
    { "name": "DR", "shortcut": "d" },
    { "name": "AMD", "shortcut": "a" },
    { "name": "RVO", "shortcut": "v" },
    { "name": "视网膜动脉阻塞", "shortcut": "r" },
    { "name": "视网膜脱离", "shortcut": "t" },
    { "name": "黄斑前膜", "shortcut": "m" },
    { "name": "黄斑裂孔", "shortcut": "h" },
    { "name": "病理性近视", "shortcut": "p" },
    { "name": "豹纹状眼底", "shortcut": "h" },
    { "name": "其他眼底疾病", "shortcut": "o" },
    { "name": "眼底未见明显异常", "shortcut": "n" }
  ],
  "folders": {
    "黄斑前膜": "黄斑前膜",
    "黄斑裂孔": "黄斑裂孔"
  }
}
```

MedLabeller writes feedback to `medlabeller-results.json` and customized labels/shortcuts to `medlabeller-settings.json` inside the selected data folder.

## Keyboard

- `Enter`: confirm the predefined label when no correction is selected; submit selected labels when corrections are selected.
- `Backspace`: clear the current image feedback.
- `Left` / `Right`: previous or next image.
- Label shortcuts such as `b`, `g`, `d`: select labels.
- `+` / `-` / `0`: zoom in, zoom out, fit full image.
- After zooming, drag the image or use the horizontal and vertical sliders to inspect different areas.
- `Confirm Label` confirms the predefined/current label for the image.

## Package

```powershell
npm.cmd run dist
```

Windows builds produce a portable executable. macOS builds produce a zip package.

GitHub Actions builds a Windows portable package and a macOS Universal zip on every push to `main`, then refreshes the prerelease named `preview`.
