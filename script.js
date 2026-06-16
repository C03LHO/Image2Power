/* =========================================================
   Image2Power — script.js
   Conversor de imagens e SVG para formatos do Power Apps.
   Roda 100% no navegador. Nenhum dado sai do dispositivo.
   APIs nativas: FileReader, Clipboard, Blob, Canvas, URL, DOMParser.
   ========================================================= */

"use strict";

/* ------------------------------------------------------------------
   Estado da aplicação
   kind: 'raster' (PNG/JPG/...) | 'svg' (arquivo .svg ou colado)
------------------------------------------------------------------ */
const state = {
  kind: null,
  fileName: "",
  mime: "",
  ext: "",
  originalSize: 0,
  rasterOriginalUrl: "", // Data URL original (sem otimizar)
  rasterDataUrl: "",     // Data URL usada na saída (otimizada ou não)
  rasterImg: null,       // <img> carregada (para o canvas)
  naturalW: 0,
  naturalH: 0,
  svgSource: "",         // SVG já sanitizado (texto bruto)
};

const ACCEPTED = ["png", "jpg", "jpeg", "webp", "gif", "svg"];
const TOKEN = "__ICONCOLOR__";
const SIZE_WARNING = 32000; // caracteres

/* ------------------------------------------------------------------
   Referências do DOM
------------------------------------------------------------------ */
const $ = (id) => document.getElementById(id);
const el = {
  themeToggle: $("themeToggle"),
  tabImage: $("tab-image"),
  tabSvg: $("tab-svg"),
  panelImage: $("panel-image"),
  panelSvg: $("panel-svg"),
  dropzone: $("dropzone"),
  fileInput: $("fileInput"),
  // otimização
  optimizePanel: $("optimizePanel"),
  optEnable: $("optEnable"),
  optControls: $("optControls"),
  optMaxW: $("optMaxW"),
  optQuality: $("optQuality"),
  optQualityVal: $("optQualityVal"),
  optSavings: $("optSavings"),
  // info
  fileInfo: $("fileInfo"),
  infoName: $("infoName"),
  infoType: $("infoType"),
  infoDims: $("infoDims"),
  infoOriginal: $("infoOriginal"),
  infoConverted: $("infoConverted"),
  // svg
  svgInput: $("svgInput"),
  processSvg: $("processSvg"),
  // preview
  previewWrap: $("previewWrap"),
  preview: $("preview"),
  // config
  configCard: $("configCard"),
  pafOptions: $("pafOptions"),
  pafRasterNote: $("pafRasterNote"),
  colorGroup: $("colorGroup"),
  encodingGroup: $("encodingGroup"),
  layoutGroup: $("layoutGroup"),
  colorControls: $("colorControls"),
  colorPicker: $("colorPicker"),
  colorHex: $("colorHex"),
  dynamicColor: $("dynamicColor"),
  varRow: $("varRow"),
  varName: $("varName"),
  varHint: $("varHint"),
  // output
  output: $("output"),
  outputTitle: $("outputTitle"),
  charCounter: $("charCounter"),
  convertBtn: $("convertBtn"),
  copyBtn: $("copyBtn"),
  downloadBtn: $("downloadBtn"),
  clearBtn: $("clearBtn"),
  status: $("status"),
};

/* ==================================================================
   1. TEMA (claro/escuro) com persistência
================================================================== */
function initTheme() {
  const saved = localStorage.getItem("i2p-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  setTheme(saved || (prefersDark ? "dark" : "light"));
  el.themeToggle.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setTheme(next);
  });
}
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("i2p-theme", theme);
  el.themeToggle.querySelector(".theme-icon").textContent = theme === "dark" ? "☀" : "◐";
}

/* ==================================================================
   2. ABAS
================================================================== */
function initTabs() {
  el.tabImage.addEventListener("click", () => switchTab("image"));
  el.tabSvg.addEventListener("click", () => switchTab("svg"));
}
function switchTab(which) {
  const isImage = which === "image";
  el.tabImage.classList.toggle("is-active", isImage);
  el.tabSvg.classList.toggle("is-active", !isImage);
  el.tabImage.setAttribute("aria-selected", String(isImage));
  el.tabSvg.setAttribute("aria-selected", String(!isImage));
  el.tabImage.tabIndex = isImage ? 0 : -1;
  el.tabSvg.tabIndex = isImage ? -1 : 0;
  el.panelImage.hidden = !isImage;
  el.panelSvg.hidden = isImage;
}

/* ==================================================================
   3. UPLOAD DE IMAGEM (clique + arrastar e soltar + colar)
================================================================== */
function initImageUpload() {
  el.dropzone.addEventListener("click", () => el.fileInput.click());
  el.dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      el.fileInput.click();
    }
  });
  el.fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
  });

  ["dragenter", "dragover"].forEach((evt) =>
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.add("is-dragover");
    })
  );
  ["dragleave", "drop"].forEach((evt) =>
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.remove("is-dragover");
    })
  );
  el.dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
}

/* Colar (Ctrl+V): imagem da área de transferência ou código SVG. */
function initPaste() {
  window.addEventListener("paste", (e) => {
    const data = e.clipboardData;
    if (!data) return;

    for (const item of data.items || []) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = (item.type.split("/")[1] || "png").replace("svg+xml", "svg");
          switchTab("image");
          handleFile(new File([blob], blob.name || `colado.${ext}`, { type: item.type }));
          return;
        }
      }
    }

    // Texto SVG — mas deixe o comportamento padrão se já estiver na textarea.
    if (document.activeElement === el.svgInput) return;
    const text = data.getData("text");
    if (text && /<svg[\s>]/i.test(text)) {
      e.preventDefault();
      switchTab("svg");
      el.svgInput.value = text;
      processPastedSvg();
    }
  });
}

/* Lê o arquivo enviado e decide o tratamento por extensão. */
function handleFile(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (!ACCEPTED.includes(ext)) {
    showStatus(`Formato não suportado: .${ext}. Use PNG, JPG, JPEG, WEBP, GIF ou SVG.`, "error");
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => showStatus("Erro ao ler o arquivo. Tente novamente.", "error");

  if (ext === "svg") {
    reader.onload = () => {
      const clean = sanitizeSvg(String(reader.result));
      if (!/<svg[\s>]/i.test(clean)) {
        showStatus("O arquivo não parece conter um elemento <svg> válido.", "error");
        return;
      }
      setSvgSource(clean, file.name, file.size);
    };
    reader.readAsText(file);
  } else {
    reader.onload = () => loadRaster(String(reader.result), file.name, file.type, file.size, ext);
    reader.readAsDataURL(file);
  }
}

/* Prepara uma imagem rasterizada e o painel de otimização. */
function loadRaster(dataUrl, name, mime, size, ext) {
  state.kind = "raster";
  state.fileName = name;
  state.ext = ext;
  state.mime = mime || `image/${ext === "jpg" ? "jpeg" : ext}`;
  state.originalSize = size;
  state.rasterOriginalUrl = dataUrl;
  state.rasterDataUrl = dataUrl;
  state.svgSource = "";

  el.optimizePanel.hidden = false;

  const img = new Image();
  img.onload = () => {
    state.rasterImg = img;
    state.naturalW = img.naturalWidth;
    state.naturalH = img.naturalHeight;
    el.optMaxW.value = img.naturalWidth || "";
    refreshConfigForKind();
    applyOptimization();
    showStatus("Imagem carregada com sucesso.", "success");
  };
  img.onerror = () => {
    // Sem dimensões: ainda assim gera a saída com o original.
    state.rasterImg = null;
    state.naturalW = state.naturalH = 0;
    renderPreview(state.rasterDataUrl);
    refreshConfigForKind();
    generateOutput();
    showStatus("Imagem carregada (sem pré-visualização de dimensões).", "warning");
  };
  img.src = dataUrl;
}

/* ==================================================================
   4. OTIMIZAÇÃO DE IMAGEM (canvas)
================================================================== */
function applyOptimization() {
  if (state.kind !== "raster") return;

  el.optControls.hidden = !el.optEnable.checked;

  if (!el.optEnable.checked || !state.rasterImg) {
    state.rasterDataUrl = state.rasterOriginalUrl;
    el.optSavings.textContent = "";
  } else {
    state.rasterDataUrl = reencodeRaster();
    updateSavings();
  }
  renderPreview(state.rasterDataUrl);
  generateOutput();
}

/* Redimensiona/recomprime via canvas e devolve uma nova Data URL. */
function reencodeRaster() {
  const img = state.rasterImg;
  const maxW = Math.max(16, parseInt(el.optMaxW.value, 10) || img.naturalWidth);
  const scale = Math.min(1, maxW / img.naturalWidth); // nunca amplia
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(img, 0, 0, w, h);

  let type = checkedValue("optFormat", "keep");
  if (type === "keep") type = state.mime && state.mime !== "image/gif" ? state.mime : "image/png";
  const quality = (parseInt(el.optQuality.value, 10) || 85) / 100;

  try {
    const url = canvas.toDataURL(type, quality);
    // Alguns navegadores ignoram formatos não suportados e voltam a PNG.
    return url.startsWith("data:image/") ? url : canvas.toDataURL("image/png");
  } catch (e) {
    return canvas.toDataURL("image/png");
  }
}

function updateSavings() {
  const now = base64Bytes(state.rasterDataUrl);
  const pct = state.originalSize ? Math.round((1 - now / state.originalSize) * 100) : 0;
  const sign = pct >= 0 ? "−" : "+";
  let msg = `${formatBytes(state.originalSize)} → ${formatBytes(now)} (${sign}${Math.abs(pct)}%)`;
  if (state.ext === "gif") msg += " · GIF perde a animação";
  el.optSavings.textContent = msg;
}

/* ==================================================================
   5. ENTRADA MANUAL DE SVG
================================================================== */
function initSvgInput() {
  el.processSvg.addEventListener("click", processPastedSvg);
  el.svgInput.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      processPastedSvg();
    }
  });
}
function processPastedSvg() {
  const raw = el.svgInput.value.trim();
  if (!raw) {
    showStatus("Cole um código SVG antes de processar.", "error");
    return;
  }
  if (!/<svg[\s>]/i.test(raw)) {
    showStatus('O texto colado não parece começar com "<svg". Verifique o conteúdo.', "error");
    return;
  }
  setSvgSource(sanitizeSvg(raw), "imagem", new Blob([raw]).size);
}

/* Define o SVG como fonte ativa e atualiza a interface. */
function setSvgSource(svg, fileName, size) {
  state.kind = "svg";
  state.fileName = fileName || "imagem";
  state.ext = "svg";
  state.mime = "image/svg+xml";
  state.originalSize = size || new Blob([svg]).size;
  state.svgSource = svg;
  state.rasterOriginalUrl = state.rasterDataUrl = "";
  state.rasterImg = null;

  el.optimizePanel.hidden = true;

  // Preview seguro: renderiza o SVG como imagem (não executa scripts).
  renderPreview("data:image/svg+xml;base64," + svgToBase64(svg));
  refreshConfigForKind();
  generateOutput();

  showStatus(
    svgHasParseError(svg) ? "SVG processado — atenção: possível erro de sintaxe." : "SVG processado com sucesso.",
    svgHasParseError(svg) ? "warning" : "success"
  );
}

/* ==================================================================
   6. SANITIZAÇÃO, VALIDAÇÃO, MINIFICAÇÃO E FORMATAÇÃO DE SVG
================================================================== */
function sanitizeSvg(svg) {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<script[^>]*\/>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, "");
}

/* Valida a sintaxe com o parser nativo (sem renderizar scripts). */
function svgHasParseError(svg) {
  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    return !!doc.querySelector("parsererror");
  } catch (_) {
    return false;
  }
}

function minifySvg(svg) {
  return svg
    .replace(/<\?xml[\s\S]*?\?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/[\n\r\t]+/g, " ")
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+>/g, ">")
    .replace(/<\s+/g, "<")
    .trim();
}

/* Indenta o SVG (cada elemento em sua linha). */
function prettySvg(svg, unit = "  ") {
  const tokens = minifySvg(svg).replace(/></g, ">\n<").split("\n");
  let depth = 0;
  const out = [];
  for (const raw of tokens) {
    const tok = raw.trim();
    if (!tok) continue;
    const isClosing = /^<\//.test(tok);
    const isSelfClose = /\/>\s*$/.test(tok);
    const isMeta = /^<[!?]/.test(tok);
    const isOpening = /^<[a-zA-Z]/.test(tok) && !isSelfClose && !isMeta;
    const hasInlineClose = isOpening && /<\/[a-zA-Z]/.test(tok);
    if (isClosing) depth = Math.max(0, depth - 1);
    out.push(unit.repeat(depth) + tok);
    if (isOpening && !hasInlineClose) depth++;
  }
  return out.join("\n");
}

function svgToBase64(svg) {
  return btoa(unescape(encodeURIComponent(svg)));
}

/* Aplica uma cor única a fills/strokes do SVG (preservando "none"). */
function applySvgColor(svg, color) {
  let out = svg.replace(/currentColor/g, color);
  const attr = (input, name) =>
    input.replace(new RegExp(`(${name}\\s*=\\s*)(["'])(.*?)\\2`, "gi"), (m, p1, q, val) =>
      val.trim().toLowerCase() === "none" ? m : `${p1}"${color}"`);
  out = attr(out, "fill");
  out = attr(out, "stroke");
  const style = (input, prop) =>
    input.replace(new RegExp(`(${prop}\\s*:\\s*)([^;"'}]+)`, "gi"), (m, p1, val) =>
      val.trim().toLowerCase() === "none" ? m : `${p1}${color}`);
  out = style(out, "fill");
  out = style(out, "stroke");
  if (!/<svg[^>]*\sfill\s*=/i.test(out)) {
    out = out.replace(/<svg\b/i, `<svg fill="${color}"`);
  }
  return out;
}

function multilineLiteral(text, pad) {
  return text.split("\n").map((l, i) => (i === 0 ? `${pad}"${l}` : `${pad}${l}`)).join("\n") + `"`;
}

/* ==================================================================
   7. LEITURA DAS OPÇÕES
================================================================== */
const checkedValue = (name, fallback) => {
  const c = document.querySelector(`input[name="${name}"]:checked`);
  return c ? c.value : fallback;
};
const getFormat = () => checkedValue("format", "base64");
const getColorMode = () => checkedValue("colorMode", "original");
const getEncoding = () => checkedValue("encoding", "encodeurl");
const getLayout = () => checkedValue("layout", "pretty");

/* ==================================================================
   8. GERAÇÃO DA SAÍDA
================================================================== */
const TITLES = { base64: "base64.txt", min: "svg-min.svg", uri: "svg-uri.txt", powerapps: "powerfx.txt" };

function generateOutput() {
  if (!state.kind) return;
  const format = getFormat();
  let out = "";

  if (state.kind === "raster") {
    out = format === "powerapps" ? `"${state.rasterDataUrl}"` : state.rasterDataUrl;
  } else {
    out = buildSvgOutput(format);
  }

  el.output.value = out;
  el.outputTitle.textContent = TITLES[format] || "resultado";
  updateOutputMeta();
  updateSourceInfo();
}

function buildSvgOutput(format) {
  const min = minifySvg(state.svgSource);
  switch (format) {
    case "min": return min;
    case "base64": return "data:image/svg+xml;base64," + svgToBase64(min);
    case "uri": return "data:image/svg+xml;utf8," + encodeURIComponent(min);
    case "powerapps": return buildPowerAppsFormula(min);
    default: return min;
  }
}

/* Monta a fórmula Power Apps totalmente personalizável. */
function buildPowerAppsFormula(min) {
  const encoding = getEncoding();
  const pretty = getLayout() === "pretty";
  const colorMode = getColorMode();
  const dynamic = el.dynamicColor.checked && colorMode === "single" && encoding !== "base64";

  let svg = min;
  if (colorMode === "single") {
    svg = applySvgColor(svg, dynamic ? TOKEN : (el.colorHex.value || "#FFFFFF"));
  }

  if (encoding === "base64") {
    return `"data:image/svg+xml;base64,${svgToBase64(svg)}"`;
  }
  if (encoding === "percent") {
    return `"data:image/svg+xml;utf8,${encodeURIComponent(svg)}"`;
  }

  const body = pretty ? prettySvg(svg) : svg;
  const singleQuoted = body.replace(/"/g, "'");

  if (dynamic) {
    const varName = (el.varName.value || "varIconColor").trim();
    if (!pretty) {
      return `"data:image/svg+xml;utf8," & EncodeUrl(Substitute("${singleQuoted}", "${TOKEN}", ${varName}))`;
    }
    return [
      `"data:image/svg+xml;utf8," & EncodeUrl(`,
      `  Substitute(`,
      `${multilineLiteral(singleQuoted, "    ")},`,
      `    "${TOKEN}",`,
      `    ${varName}`,
      `  )`,
      `)`,
    ].join("\n");
  }

  if (!pretty) {
    return `"data:image/svg+xml;utf8," & EncodeUrl("${singleQuoted}")`;
  }
  return `"data:image/svg+xml;utf8," & EncodeUrl(\n${multilineLiteral(singleQuoted, "  ")}\n)`;
}

/* ==================================================================
   9. PREVIEW (renderiza como <img>, sem executar scripts)
================================================================== */
function renderPreview(dataUrl) {
  el.preview.textContent = "";
  const img = document.createElement("img");
  img.alt = "Pré-visualização da imagem";
  img.src = dataUrl;
  img.onerror = () => {
    el.preview.innerHTML = '<span class="preview-empty">Não foi possível pré-visualizar este conteúdo.</span>';
  };
  el.preview.appendChild(img);
  el.previewWrap.hidden = false;
}

/* ==================================================================
   10. INFORMAÇÕES DA FONTE E CONTADORES
================================================================== */
function updateSourceInfo() {
  if (!state.kind) {
    el.fileInfo.hidden = true;
    return;
  }
  el.fileInfo.hidden = false;
  el.infoName.textContent = state.fileName || "—";
  el.infoType.textContent = state.mime || "—";
  el.infoDims.textContent = sourceDimensions();
  el.infoOriginal.textContent = formatBytes(state.originalSize);
  el.infoConverted.textContent = formatBytes(new Blob([el.output.value]).size);
}

function sourceDimensions() {
  if (state.kind === "raster") return state.naturalW ? `${state.naturalW} × ${state.naturalH} px` : "—";
  return svgDimensions(state.svgSource);
}
function svgDimensions(svg) {
  const head = (svg.match(/<svg[^>]*>/i) || [""])[0];
  const w = head.match(/\bwidth\s*=\s*["']?([\d.]+)/i);
  const h = head.match(/\bheight\s*=\s*["']?([\d.]+)/i);
  if (w && h) return `${+w[1]} × ${+h[1]}`;
  const vb = head.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  if (vb) {
    const p = vb[1].trim().split(/[\s,]+/).map(Number);
    if (p.length === 4) return `${p[2]} × ${p[3]} (viewBox)`;
  }
  return "—";
}

function updateOutputMeta() {
  const text = el.output.value;
  const len = text.length;
  el.charCounter.textContent = `${len.toLocaleString("pt-BR")} caracteres · ${formatBytes(new Blob([text]).size)}`;
  if (len > SIZE_WARNING) {
    showStatus(
      `Resultado grande (${len.toLocaleString("pt-BR")} caracteres). ` +
      `Pode não renderizar em alguns controles do Power Apps — tente otimizar a imagem.`,
      "warning"
    );
  }
}

/* ==================================================================
   11. VISIBILIDADE DA CONFIGURAÇÃO POR TIPO DE FONTE
================================================================== */
function refreshConfigForKind() {
  el.configCard.hidden = false;
  const isRaster = state.kind === "raster";

  document.querySelectorAll(".seg[data-svg-only]").forEach((item) => {
    const input = item.querySelector("input");
    input.disabled = isRaster;
    item.classList.toggle("is-disabled", isRaster);
    if (isRaster && input.checked) {
      document.querySelector('input[name="format"][value="base64"]').checked = true;
    }
  });
  updatePafVisibility();
}

function updatePafVisibility() {
  const isPowerApps = getFormat() === "powerapps";
  el.pafOptions.hidden = !isPowerApps;

  const isRaster = state.kind === "raster";
  el.pafRasterNote.hidden = !isRaster;
  el.colorGroup.hidden = isRaster;
  el.encodingGroup.hidden = isRaster;
  el.layoutGroup.hidden = isRaster;

  el.colorControls.hidden = getColorMode() !== "single";
  el.varRow.hidden = !el.dynamicColor.checked;
}

/* ==================================================================
   12. AÇÕES: copiar, baixar, limpar
================================================================== */
async function copyOutput() {
  const text = el.output.value;
  if (!text) {
    showStatus("Não há resultado para copiar.", "error");
    return;
  }
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      fallbackCopy(text);
    }
    flashButton(el.copyBtn, "Copiado ✓");
    showStatus("Resultado copiado para a área de transferência!", "success");
  } catch (err) {
    try {
      fallbackCopy(text);
      flashButton(el.copyBtn, "Copiado ✓");
      showStatus("Resultado copiado!", "success");
    } catch (e2) {
      showStatus("Não foi possível copiar automaticamente. Selecione e copie manualmente.", "error");
    }
  }
}
function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  if (!ok) throw new Error("execCommand copy falhou");
}
function flashButton(btn, text) {
  if (btn.dataset.flashing) return;
  btn.dataset.flashing = "1";
  const original = btn.textContent;
  btn.textContent = text;
  setTimeout(() => {
    btn.textContent = original;
    delete btn.dataset.flashing;
  }, 1400);
}

function downloadOutput() {
  const text = el.output.value;
  if (!text) {
    showStatus("Não há resultado para baixar.", "error");
    return;
  }
  const base = (state.fileName || "image2power").replace(/\.[^.]+$/, "");
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${base || "image2power"}-${getFormat()}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showStatus("Arquivo .txt baixado.", "success");
}

function clearAll() {
  Object.assign(state, {
    kind: null, fileName: "", mime: "", ext: "", originalSize: 0,
    rasterOriginalUrl: "", rasterDataUrl: "", rasterImg: null,
    naturalW: 0, naturalH: 0, svgSource: "",
  });
  el.fileInput.value = "";
  el.svgInput.value = "";
  el.output.value = "";
  el.preview.textContent = "";
  el.previewWrap.hidden = true;
  el.fileInfo.hidden = true;
  el.optimizePanel.hidden = true;
  el.optEnable.checked = false;
  el.optControls.hidden = true;
  el.optSavings.textContent = "";
  el.configCard.hidden = true;
  el.outputTitle.textContent = "resultado";
  el.charCounter.textContent = "0 caracteres";
  showStatus("Campos limpos.", "success");
}

/* ==================================================================
   13. UTILITÁRIOS
================================================================== */
function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(i ? 2 : 0)} ${units[i]}`;
}

/* Bytes reais (decodificados) de uma Data URL base64. */
function base64Bytes(dataUrl) {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return 0;
  const b64 = dataUrl.slice(comma + 1);
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

let statusTimer = null;
function showStatus(message, type) {
  el.status.textContent = message;
  el.status.className = `status ${type || ""}`.trim();
  if (statusTimer) clearTimeout(statusTimer);
  if (type !== "warning") {
    statusTimer = setTimeout(() => {
      el.status.textContent = "";
      el.status.className = "status";
    }, 4000);
  }
}

function syncColorInputs(source) {
  if (source === "picker") {
    el.colorHex.value = el.colorPicker.value.toUpperCase();
  } else if (source === "hex") {
    const v = el.colorHex.value.trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(v)) {
      el.colorHex.value = (v.startsWith("#") ? v : "#" + v).toUpperCase();
      el.colorPicker.value = el.colorHex.value;
    }
  }
  el.varHint.textContent = `Set(${(el.varName.value || "varIconColor").trim()}, "${el.colorHex.value}")`;
}

/* ==================================================================
   14. LISTENERS DE CONFIGURAÇÃO (regeneram a saída ao vivo)
================================================================== */
function initConfigListeners() {
  ["format", "colorMode"].forEach((name) =>
    document.querySelectorAll(`input[name="${name}"]`).forEach((input) =>
      input.addEventListener("change", () => {
        updatePafVisibility();
        generateOutput();
      })
    )
  );
  ["encoding", "layout"].forEach((name) =>
    document.querySelectorAll(`input[name="${name}"]`).forEach((input) =>
      input.addEventListener("change", generateOutput)
    )
  );

  el.dynamicColor.addEventListener("change", () => {
    updatePafVisibility();
    generateOutput();
  });

  document.querySelectorAll(".swatch").forEach((swatch) =>
    swatch.addEventListener("click", () => {
      el.colorHex.value = swatch.dataset.color.toUpperCase();
      el.colorPicker.value = swatch.dataset.color;
      syncColorInputs();
      generateOutput();
    })
  );

  el.colorPicker.addEventListener("input", () => {
    syncColorInputs("picker");
    generateOutput();
  });
  el.colorHex.addEventListener("input", () => {
    syncColorInputs("hex");
    generateOutput();
  });
  el.varName.addEventListener("input", () => {
    syncColorInputs();
    generateOutput();
  });
}

/* Listeners do painel de otimização. */
function initOptimizeListeners() {
  const reapply = debounce(applyOptimization, 130);
  el.optEnable.addEventListener("change", applyOptimization);
  el.optMaxW.addEventListener("input", reapply);
  el.optQuality.addEventListener("input", () => {
    el.optQualityVal.textContent = `${el.optQuality.value}%`;
    reapply();
  });
  document.querySelectorAll('input[name="optFormat"]').forEach((input) =>
    input.addEventListener("change", applyOptimization)
  );
}

/* ==================================================================
   15. INICIALIZAÇÃO
================================================================== */
function init() {
  initTheme();
  initTabs();
  initImageUpload();
  initPaste();
  initSvgInput();
  initConfigListeners();
  initOptimizeListeners();

  el.convertBtn.addEventListener("click", () => {
    if (!state.kind) {
      showStatus("Envie uma imagem ou processe um SVG primeiro.", "error");
      return;
    }
    generateOutput();
    showStatus("Resultado gerado.", "success");
  });
  el.copyBtn.addEventListener("click", copyOutput);
  el.downloadBtn.addEventListener("click", downloadOutput);
  el.clearBtn.addEventListener("click", clearAll);

  syncColorInputs();
}

document.addEventListener("DOMContentLoaded", init);
