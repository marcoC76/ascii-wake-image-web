"use strict";

const MAX_EDGE = 8192;
const MAX_PIXELS = 48_000_000;
const PREVIEW_EDGE = 1400;
const MAX_CELLS = 400_000;

const elements = {
  input: document.querySelector("#image-input"),
  dropZone: document.querySelector("#drop-zone"),
  fileName: document.querySelector("#file-name"),
  canvas: document.querySelector("#preview"),
  emptyState: document.querySelector("#empty-state"),
  density: document.querySelector("#density"),
  densityValue: document.querySelector("#density-value"),
  ramp: document.querySelector("#ramp"),
  brightness: document.querySelector("#brightness"),
  brightnessValue: document.querySelector("#brightness-value"),
  contrast: document.querySelector("#contrast"),
  contrastValue: document.querySelector("#contrast-value"),
  sharpness: document.querySelector("#sharpness"),
  sharpnessValue: document.querySelector("#sharpness-value"),
  dither: document.querySelector("#dither"),
  hue: document.querySelector("#hue"),
  hueValue: document.querySelector("#hue-value"),
  saturation: document.querySelector("#saturation"),
  saturationValue: document.querySelector("#saturation-value"),
  background: document.querySelector("#background-color"),
  backgroundValue: document.querySelector("#background-value"),
  textColor: document.querySelector("#text-color"),
  textValue: document.querySelector("#text-value"),
  colorMode: document.querySelector("#color-mode"),
  exportSize: document.querySelector("#export-size"),
  exportFormat: document.querySelector("#export-format"),
  exportDimensions: document.querySelector("#export-dimensions"),
  dimensions: document.querySelector("#dimensions"),
  status: document.querySelector("#status"),
  download: document.querySelector("#download-button"),
  copy: document.querySelector("#copy-button"),
  reset: document.querySelector("#reset-button"),
  install: document.querySelector("#install-button"),
};

const sourceCanvas = document.createElement("canvas");
const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
const outputContext = elements.canvas.getContext("2d");
let currentImage = null;
let currentFileName = "ascii-wake";
let asciiLines = [];
let renderFrame = 0;
let installPrompt = null;

function announce(message, error = false) {
  elements.status.textContent = message;
  elements.status.style.color = error ? "#ff9d8e" : "";
}

function queueRender() {
  if (!currentImage || renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    try {
      renderPreview();
    } catch (error) {
      console.error("ASCII Wake render failed:", error);
      announce("This image is too large to render in this browser.", true);
    }
  });
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - chroma / 2;
  let rgb;
  if (h < 60) rgb = [chroma, x, 0];
  else if (h < 120) rgb = [x, chroma, 0];
  else if (h < 180) rgb = [0, chroma, x];
  else if (h < 240) rgb = [0, x, chroma];
  else if (h < 300) rgb = [x, 0, chroma];
  else rgb = [chroma, 0, x];
  return rgb.map((channel) => Math.round((channel + m) * 255));
}

function adjustedColor(r, g, b, hueShift, saturationScale) {
  const [hue, saturation, lightness] = rgbToHsl(r, g, b);
  return hslToRgb(
    (hue + hueShift + 360) % 360,
    Math.min(1, saturation * saturationScale),
    lightness,
  );
}

function targetDimensions(image, longEdge) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const scale = longEdge / Math.max(width, height);
  let targetWidth = Math.max(1, Math.round(width * scale));
  let targetHeight = Math.max(1, Math.round(height * scale));
  if (targetWidth * targetHeight > MAX_PIXELS) {
    const areaScale = Math.sqrt(MAX_PIXELS / (targetWidth * targetHeight));
    targetWidth = Math.floor(targetWidth * areaScale);
    targetHeight = Math.floor(targetHeight * areaScale);
  }
  return [targetWidth, targetHeight];
}

function renderToCanvas(canvas, image, longEdge, isPreview) {
  const [outputWidth, outputHeight] = targetDimensions(image, longEdge);
  const aspect = outputWidth / outputHeight;
  const columns = Number(elements.density.value);
  const rows = Math.max(1, Math.min(
    Math.round(columns / aspect / 2),
    Math.floor(MAX_CELLS / columns),
  ));
  const cellWidth = outputWidth / columns;
  const cellHeight = outputHeight / rows;
  const fontSize = Math.max(1, Math.min(cellWidth / 0.62, cellHeight / 1.28));
  const context = canvas.getContext("2d");

  sourceCanvas.width = columns;
  sourceCanvas.height = rows;
  sourceContext.clearRect(0, 0, columns, rows);
  sourceContext.drawImage(image, 0, 0, columns, rows);
  const sourcePixels = sourceContext.getImageData(0, 0, columns, rows).data;
  const cellCount = columns * rows;
  const luminance = new Float32Array(cellCount);
  const brightness = Number(elements.brightness.value);
  const contrast = Number(elements.contrast.value);
  const sharpness = Number(elements.sharpness.value) / 100;

  for (let i = 0; i < cellCount; i += 1) {
    const offset = i * 4;
    const original = 0.2126 * sourcePixels[offset]
      + 0.7152 * sourcePixels[offset + 1]
      + 0.0722 * sourcePixels[offset + 2];
    luminance[i] = Math.max(0, Math.min(255,
      (original - 128) * contrast + 128 + brightness * 1.27));
  }

  if (sharpness > 0) {
    const sharpened = new Float32Array(luminance);
    for (let y = 1; y < rows - 1; y += 1) {
      for (let x = 1; x < columns - 1; x += 1) {
        const i = y * columns + x;
        const neighbors = luminance[i - 1] + luminance[i + 1]
          + luminance[i - columns] + luminance[i + columns];
        sharpened[i] = Math.max(0, Math.min(255,
          luminance[i] + (luminance[i] * 4 - neighbors) * sharpness));
      }
    }
    luminance.set(sharpened);
  }

  if (elements.dither.checked) {
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < columns; x += 1) {
        const i = y * columns + x;
        const quantized = Math.round(luminance[i] / 255 * 15) / 15 * 255;
        const error = luminance[i] - quantized;
        luminance[i] = quantized;
        if (x + 1 < columns) luminance[i + 1] += error * 7 / 16;
        if (y + 1 < rows) {
          if (x > 0) luminance[i + columns - 1] += error * 3 / 16;
          luminance[i + columns] += error * 5 / 16;
          if (x + 1 < columns) luminance[i + columns + 1] += error / 16;
        }
      }
    }
  }

  const ramp = [...elements.ramp.value].filter((char) => char !== "\n" && char !== "\r");
  if (!ramp.length) throw new Error("Character ramp is empty");
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  context.fillStyle = elements.background.value;
  context.fillRect(0, 0, outputWidth, outputHeight);
  context.font = `${fontSize}px "Courier New", monospace`;
  context.textBaseline = "top";
  context.textAlign = "left";

  const hueShift = Number(elements.hue.value);
  const saturationScale = Number(elements.saturation.value) / 100;
  const useColor = elements.colorMode.checked;
  const glyphColor = elements.textColor.value;
  const lines = [];

  for (let y = 0; y < rows; y += 1) {
    let line = "";
    for (let x = 0; x < columns; x += 1) {
      const i = y * columns + x;
      const offset = i * 4;
      const index = Math.max(0, Math.min(ramp.length - 1,
        Math.floor(luminance[i] / 256 * ramp.length)));
      const character = ramp[index];
      line += character;
      if (character.trim() === "") continue;

      if (useColor) {
        const [r, g, b] = adjustedColor(
          sourcePixels[offset],
          sourcePixels[offset + 1],
          sourcePixels[offset + 2],
          hueShift,
          saturationScale,
        );
        context.fillStyle = `rgb(${r} ${g} ${b})`;
      } else {
        context.fillStyle = glyphColor;
      }
      context.fillText(character, x * cellWidth, y * cellHeight);
    }
    lines.push(line);
  }
  return { width: outputWidth, height: outputHeight, lines, preview: isPreview };
}

function renderPreview() {
  if (!currentImage) return;
  const result = renderToCanvas(
    elements.canvas,
    currentImage,
    PREVIEW_EDGE,
    true,
  );
  asciiLines = result.lines;
  elements.canvas.style.display = "block";
  elements.emptyState.hidden = true;
  elements.dimensions.textContent = `${result.width} × ${result.height} PREVIEW`;
  updateExportLabel();
  announce("Preview ready · full-resolution export available");
}

function selectedLongEdge() {
  const value = elements.exportSize.value;
  if (value === "preview") return PREVIEW_EDGE;
  if (value === "max") return MAX_EDGE;
  return Math.min(MAX_EDGE, Math.max(256, Number(value)));
}

function updateExportLabel() {
  const edge = selectedLongEdge();
  const presetLabels = { 2560: "2K", 3840: "4K", 6144: "6K", 7680: "8K" };
  elements.exportDimensions.textContent = edge === PREVIEW_EDGE && elements.exportSize.value === "preview"
    ? "PREVIEW EXPORT"
    : `${elements.exportSize.value === "max" ? "MAX" : presetLabels[edge] || `${Math.round(edge / 1024)}K`} EXPORT`;
}

async function loadFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    announce("Choose an image file to get started.", true);
    return;
  }
  try {
    const bitmap = await createImageBitmap(file);
    if (currentImage && typeof currentImage.close === "function") currentImage.close();
    currentImage = bitmap;
    currentFileName = file.name.replace(/\.[^.]+$/, "") || "ascii-wake";
    elements.fileName.textContent = file.name;
    elements.dimensions.textContent = `${bitmap.width} × ${bitmap.height} SOURCE`;
    elements.dropZone.classList.remove("drag-over");
    announce("");
    queueRender();
  } catch (error) {
    console.error("Could not decode image:", error);
    announce("This image could not be opened. Try PNG, JPG, or WEBP.", true);
  }
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Browser could not encode this image"));
    }, type, quality);
  });
}

async function downloadImage() {
  if (!currentImage) {
    announce("Add an image before exporting.", true);
    return;
  }
  elements.download.disabled = true;
  const edge = selectedLongEdge();
  let exportCanvas;
  try {
    announce(`Rendering ${edge}px image… larger sizes may take a moment`);
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    exportCanvas = document.createElement("canvas");
    const result = renderToCanvas(exportCanvas, currentImage, edge, false);
    const type = elements.exportFormat.value;
    const blob = await canvasBlob(exportCanvas, type, type === "image/jpeg" ? 0.96 : undefined);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const extension = type === "image/jpeg" ? "jpg" : "png";
    link.href = url;
    link.download = `${currentFileName}-ascii-${result.width}x${result.height}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce(`Downloaded ${result.width} × ${result.height} ${extension.toUpperCase()}.`);
  } catch (error) {
    console.error("ASCII Wake export failed:", error);
    announce("Export exceeded this browser's available canvas memory.", true);
  } finally {
    if (exportCanvas) {
      exportCanvas.width = 0;
      exportCanvas.height = 0;
    }
    elements.download.disabled = false;
  }
}

async function copyText() {
  if (!asciiLines.length) {
    announce("Add an image before copying the ASCII text.", true);
    return;
  }
  try {
    await navigator.clipboard.writeText(asciiLines.join("\n"));
    announce("ASCII text copied to clipboard.");
  } catch (error) {
    console.error("Clipboard copy failed:", error);
    announce("Clipboard access is unavailable in this browser.", true);
  }
}

function updateLabels() {
  elements.densityValue.value = elements.density.value;
  elements.brightnessValue.value = elements.brightness.value;
  elements.contrastValue.value = Number(elements.contrast.value).toFixed(1);
  elements.sharpnessValue.value = elements.sharpness.value;
  elements.hueValue.value = `${elements.hue.value}°`;
  elements.saturationValue.value = `${elements.saturation.value}%`;
  elements.backgroundValue.textContent = elements.background.value.toUpperCase();
  elements.textValue.textContent = elements.textColor.value.toUpperCase();
}

function resetControls() {
  elements.density.value = "120";
  elements.ramp.value = "@%#*+=-:. ";
  elements.brightness.value = "0";
  elements.contrast.value = "1";
  elements.sharpness.value = "0";
  elements.dither.checked = false;
  elements.hue.value = "0";
  elements.saturation.value = "100";
  elements.background.value = "#111312";
  elements.textColor.value = "#e9f0df";
  elements.colorMode.checked = true;
  elements.exportSize.value = "3840";
  elements.exportFormat.value = "image/png";
  document.querySelectorAll(".preset").forEach((button) => {
    button.classList.toggle("active", button.dataset.ramp === elements.ramp.value);
  });
  updateLabels();
  updateExportLabel();
  queueRender();
}

elements.input.addEventListener("change", (event) => loadFile(event.target.files[0]));
elements.dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.dropZone.classList.add("drag-over");
});
elements.dropZone.addEventListener("dragleave", (event) => {
  if (!elements.dropZone.contains(event.relatedTarget)) elements.dropZone.classList.remove("drag-over");
});
elements.dropZone.addEventListener("drop", (event) => {
  event.preventDefault();
  loadFile(event.dataTransfer.files[0]);
});
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  if (!elements.dropZone.contains(event.target)) {
    event.preventDefault();
    loadFile(event.dataTransfer.files[0]);
  }
});

for (const input of [
  elements.density, elements.ramp, elements.brightness, elements.contrast,
  elements.sharpness, elements.dither, elements.hue, elements.saturation,
  elements.background, elements.textColor, elements.colorMode,
]) {
  input.addEventListener("input", () => {
    updateLabels();
    queueRender();
  });
  input.addEventListener("change", updateLabels);
}
elements.exportSize.addEventListener("change", updateExportLabel);

document.querySelectorAll(".preset").forEach((button) => {
  button.addEventListener("click", () => {
    elements.ramp.value = button.dataset.ramp;
    document.querySelectorAll(".preset").forEach((preset) => preset.classList.remove("active"));
    button.classList.add("active");
    queueRender();
  });
});
elements.ramp.addEventListener("input", () => {
  document.querySelectorAll(".preset").forEach((button) => {
    button.classList.toggle("active", button.dataset.ramp === elements.ramp.value);
  });
});
elements.download.addEventListener("click", downloadImage);
elements.copy.addEventListener("click", copyText);
elements.reset.addEventListener("click", resetControls);

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  elements.install.hidden = false;
});
elements.install.addEventListener("click", async () => {
  if (!installPrompt) {
    announce("Use your browser menu and choose Install app or Add to Home Screen.");
    return;
  }
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  elements.install.hidden = true;
});
window.addEventListener("appinstalled", () => {
  elements.install.hidden = true;
  announce("ASCII Wake is installed.");
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Offline support could not start:", error);
    });
  });
}
updateLabels();
updateExportLabel();
