"use strict";

const elements = {
  input: document.querySelector("#image-input"),
  dropZone: document.querySelector("#drop-zone"),
  fileName: document.querySelector("#file-name"),
  canvas: document.querySelector("#preview"),
  emptyState: document.querySelector("#empty-state"),
  density: document.querySelector("#density"),
  densityValue: document.querySelector("#density-value"),
  ramp: document.querySelector("#ramp"),
  contrast: document.querySelector("#contrast"),
  contrastValue: document.querySelector("#contrast-value"),
  hue: document.querySelector("#hue"),
  hueValue: document.querySelector("#hue-value"),
  saturation: document.querySelector("#saturation"),
  saturationValue: document.querySelector("#saturation-value"),
  background: document.querySelector("#background-color"),
  backgroundValue: document.querySelector("#background-value"),
  colorMode: document.querySelector("#color-mode"),
  dimensions: document.querySelector("#dimensions"),
  status: document.querySelector("#status"),
  download: document.querySelector("#download-button"),
  copy: document.querySelector("#copy-button"),
  reset: document.querySelector("#reset-button"),
};

const sourceCanvas = document.createElement("canvas");
const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
const outputContext = elements.canvas.getContext("2d", { willReadFrequently: false });
let currentImage = null;
let currentFileName = "ascii-wake";
let asciiLines = [];
let renderFrame = 0;

function announce(message, error = false) {
  elements.status.textContent = message;
  elements.status.style.color = error ? "#ff9d8e" : "";
}

function queueRender() {
  if (!currentImage || renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    render();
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
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let rgb;
  if (h < 60) rgb = [c, x, 0];
  else if (h < 120) rgb = [x, c, 0];
  else if (h < 180) rgb = [0, c, x];
  else if (h < 240) rgb = [0, x, c];
  else if (h < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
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

function render() {
  if (!currentImage) return;
  const density = Number(elements.density.value);
  const ramp = [...elements.ramp.value].filter((char) => char !== "\n" && char !== "\r");
  if (!ramp.length) {
    announce("Add at least one character to the ramp.", true);
    return;
  }

  const imageWidth = currentImage.naturalWidth || currentImage.width;
  const imageHeight = currentImage.naturalHeight || currentImage.height;
  const aspect = imageWidth / imageHeight;
  const columns = density;
  const rows = Math.max(1, Math.round(columns / aspect / 2));
  const fontSize = Math.max(7, Math.min(18, Math.round(1000 / columns)));
  const cellWidth = Math.max(4, Math.ceil(fontSize * 0.62));
  const lineHeight = Math.ceil(fontSize * 1.28);
  const outputWidth = columns * cellWidth;
  const outputHeight = rows * lineHeight;

  sourceCanvas.width = columns;
  sourceCanvas.height = rows;
  sourceContext.clearRect(0, 0, columns, rows);
  sourceContext.drawImage(currentImage, 0, 0, columns, rows);
  const pixels = sourceContext.getImageData(0, 0, columns, rows).data;

  elements.canvas.width = outputWidth;
  elements.canvas.height = outputHeight;
  outputContext.fillStyle = elements.background.value;
  outputContext.fillRect(0, 0, outputWidth, outputHeight);
  outputContext.font = `${fontSize}px "Courier New", monospace`;
  outputContext.textBaseline = "top";
  outputContext.textAlign = "left";

  const contrast = Number(elements.contrast.value);
  const hueShift = Number(elements.hue.value);
  const saturationScale = Number(elements.saturation.value) / 100;
  const useColor = elements.colorMode.checked;
  const lines = [];

  for (let y = 0; y < rows; y += 1) {
    let line = "";
    for (let x = 0; x < columns; x += 1) {
      const offset = (y * columns + x) * 4;
      const red = pixels[offset];
      const green = pixels[offset + 1];
      const blue = pixels[offset + 2];
      const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue - 128) * contrast + 128;
      const index = Math.max(0, Math.min(ramp.length - 1,
        Math.floor(luminance / 256 * ramp.length)));
      const character = ramp[index];
      line += character;
      if (character.trim() === "") continue;

      if (useColor) {
        const [r, g, b] = adjustedColor(red, green, blue, hueShift, saturationScale);
        outputContext.fillStyle = `rgb(${r} ${g} ${b})`;
      } else {
        outputContext.fillStyle = "#e9f0df";
      }
      outputContext.fillText(character, x * cellWidth, y * lineHeight);
    }
    lines.push(line);
  }
  asciiLines = lines;

  elements.canvas.style.display = "block";
  elements.emptyState.hidden = true;
  elements.dimensions.textContent = `${columns} × ${rows} CHARACTERS`;
  announce("Rendered locally · ready to export");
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
    elements.dimensions.textContent = `${imageWidthFor(bitmap)} × ${imageHeightFor(bitmap)} SOURCE`;
    elements.dropZone.classList.remove("drag-over");
    announce("");
    queueRender();
  } catch {
    announce("This image could not be opened. Try PNG, JPG, or WEBP.", true);
  }

  function imageWidthFor(image) {
    return image.naturalWidth || image.width;
  }

  function imageHeightFor(image) {
    return image.naturalHeight || image.height;
  }
}

function downloadPng() {
  if (!currentImage) {
    announce("Add an image before exporting.", true);
    return;
  }
  elements.canvas.toBlob((blob) => {
    if (!blob) {
      announce("Could not export this image.", true);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${currentFileName}-ascii.png`;
    link.click();
    URL.revokeObjectURL(url);
    announce("PNG downloaded.");
  }, "image/png");
}

async function copyText() {
  if (!asciiLines.length) {
    announce("Add an image before copying the ASCII text.", true);
    return;
  }
  try {
    await navigator.clipboard.writeText(asciiLines.join("\n"));
    announce("ASCII text copied to clipboard.");
  } catch {
    announce("Clipboard access is unavailable in this browser.", true);
  }
}

function updateLabels() {
  elements.densityValue.value = elements.density.value;
  elements.contrastValue.value = Number(elements.contrast.value).toFixed(1);
  elements.hueValue.value = `${elements.hue.value}°`;
  elements.saturationValue.value = `${elements.saturation.value}%`;
  elements.backgroundValue.textContent = elements.background.value.toUpperCase();
}

function resetControls() {
  elements.density.value = "120";
  elements.ramp.value = "@%#*+=-:. ";
  elements.contrast.value = "1";
  elements.hue.value = "0";
  elements.saturation.value = "100";
  elements.background.value = "#111312";
  elements.colorMode.checked = true;
  document.querySelectorAll(".preset").forEach((button) => {
    button.classList.toggle("active", button.dataset.ramp === elements.ramp.value);
  });
  updateLabels();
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
  elements.density, elements.ramp, elements.contrast, elements.hue,
  elements.saturation, elements.background, elements.colorMode,
]) {
  input.addEventListener("input", () => {
    updateLabels();
    queueRender();
  });
  input.addEventListener("change", updateLabels);
}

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
elements.download.addEventListener("click", downloadPng);
elements.copy.addEventListener("click", copyText);
elements.reset.addEventListener("click", resetControls);
updateLabels();
