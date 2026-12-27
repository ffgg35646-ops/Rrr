const PDF_PAGE_WIDTH = 595.28;
const PDF_PAGE_HEIGHT = 841.89;
const PDF_MARGIN = 24;
const XHTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

function encodeText(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.byteLength;
  }
  return result;
}

function applyComputedStyles(source: Element, target: Element) {
  const computed = window.getComputedStyle(source);
  const declarations: string[] = [];
  for (let index = 0; index < computed.length; index += 1) {
    const property = computed.item(index);
    const value = computed.getPropertyValue(property);
    if (property && value) declarations.push(property + ":" + value);
  }
  target.setAttribute("style", declarations.join(";"));
}

async function waitForImages(element: Element) {
  const images = Array.from(element.querySelectorAll("img"));
  await Promise.all(images.map(async (image) => {
    if (image.complete) {
      if (typeof image.decode === "function") await image.decode().catch(() => undefined);
      return;
    }
    await new Promise<void>((resolve) => {
      const finish = () => resolve();
      image.addEventListener("load", finish, { once: true });
      image.addEventListener("error", finish, { once: true });
    });
  }));
}


async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("تعذر تجهيز الصورة."));
    reader.onerror = () => reject(reader.error || new Error("تعذر تجهيز الصورة."));
    reader.readAsDataURL(blob);
  });
}

async function fetchImageDataUrl(source: string): Promise<string> {
  const url = new URL(source, window.location.href);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("مصدر صورة غير مدعوم.");
  const sameOrigin = url.origin === window.location.origin;
  const response = await fetch(url.href, { mode: sameOrigin ? "same-origin" : "cors", credentials: sameOrigin ? "same-origin" : "omit", redirect: "follow" });
  if (!response.ok) throw new Error("تعذر تحميل الصورة.");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error("المصدر ليس صورة.");
  return blobToDataUrl(blob);
}

async function inlineOrRemoveExternalImages(element: HTMLElement) {
  // Canvas bitmaps are not reliably cloned by cloneNode(), and a copied
  // tainted bitmap can poison the export canvas in Chromium/Electron. The
  // invoice's printable DOM is the source of truth, so discard nested canvases.
  element.querySelectorAll("canvas").forEach((canvas) => canvas.remove());

  const images = Array.from(element.querySelectorAll("img"));
  await Promise.all(images.map(async (image) => {
    const source = image.getAttribute("src") || "";
    image.removeAttribute("srcset");
    image.removeAttribute("sizes");
    if (!source || source.startsWith("data:") || source.startsWith("blob:")) return;
    try {
      image.setAttribute("src", await fetchImageDataUrl(source));
    } catch {
      image.removeAttribute("src");
      image.style.visibility = "hidden";
    }
  }));

  // SVG image references can taint the canvas even when ordinary <img> tags are safe.
  const svgReferences = Array.from(element.querySelectorAll("svg image, svg use, image, feImage"));
  await Promise.all(svgReferences.map(async (node) => {
    for (const attribute of ["href", "xlink:href"]) {
      const source = node.getAttribute(attribute) || "";
      if (!source || source.startsWith("#") || source.startsWith("data:") || source.startsWith("blob:")) continue;
      try {
        node.setAttribute(attribute, await fetchImageDataUrl(source));
      } catch {
        node.removeAttribute(attribute);
      }
    }
  }));

  // Pseudo-elements can paint cross-origin CSS resources without exposing a URL
  // in the cloned DOM. Disable their resource painting in the export clone.
  const pseudoSafetyStyle = document.createElement("style");
  pseudoSafetyStyle.textContent = [
    "*::before,*::after{background-image:none!important;border-image-source:none!important;",
    "mask-image:none!important;-webkit-mask-image:none!important;list-style-image:none!important;",
    "content:none!important;}"
  ].join("");
  element.prepend(pseudoSafetyStyle);

  // Remove embedded browsing/plugin surfaces from the export clone.
  element.querySelectorAll("iframe, object, embed, video, audio").forEach((node) => node.remove());
  element.querySelectorAll("source, track").forEach((node) => node.remove());

  // Inline external CSS resources (including masks and border images), not just backgrounds.
  const styledNodes = [element, ...Array.from(element.querySelectorAll<HTMLElement>("[style]"))];
  await Promise.all(styledNodes.map(async (node) => {
    const styleText = node.getAttribute("style") || "";
    const matches = Array.from(styleText.matchAll(/url\((['"]?)(.*?)\1\)/g));
    if (!matches.length) return;
    let safeStyle = styleText;
    for (const match of matches) {
      const source = String(match[2] || "").trim();
      if (!source || source.startsWith("data:") || source.startsWith("blob:") || source.startsWith("#")) continue;
      try {
        const dataUrl = await fetchImageDataUrl(source);
        safeStyle = safeStyle.replace(match[0], 'url("' + dataUrl + '")');
      } catch {
        safeStyle = safeStyle.replace(match[0], "none");
      }
    }
    node.setAttribute("style", safeStyle);
  }));
}

function removeUnsafeImageResources(element: HTMLElement) {
  // A cloned canvas can carry its original origin-clean flag into the export.
  // Remove every bitmap/media source in the last-resort, image-free PDF pass.
  element.querySelectorAll("canvas, img, svg image, image, feImage, iframe, object, embed, video, audio, source, track").forEach((node) => node.remove());
  element.querySelectorAll("style").forEach((node) => {
    node.textContent = (node.textContent || "")
      .replace(/@import[^;]+;?/gi, "")
      .replace(/url\([^)]*\)/gi, "none");
  });
  // Pseudo-elements can still paint cross-origin CSS images even after DOM image nodes are removed.
  const exportSafetyStyle = document.createElement("style");
  exportSafetyStyle.textContent = [
    "*,*::before,*::after{background-image:none!important;border-image-source:none!important;",
    "mask-image:none!important;-webkit-mask-image:none!important;list-style-image:none!important;}",
    "*::before,*::after{content:none!important;}"
  ].join("");
  element.prepend(exportSafetyStyle);
  const styledNodes = [element, ...Array.from(element.querySelectorAll<HTMLElement>("[style]"))];
  styledNodes.forEach((node) => {
    const styleText = node.getAttribute("style") || "";
    if (styleText) node.setAttribute("style", styleText.replace(/url\([^)]*\)/gi, "none"));
  });
  [element, ...Array.from(element.querySelectorAll("*"))].forEach((node) => {
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (["src", "srcset", "poster", "background"].includes(name)) {
        node.removeAttribute(attribute.name);
        continue;
      }
      if ((name === "href" || name === "xlink:href") && !value.startsWith("#") && !value.startsWith("data:") && !value.startsWith("blob:")) {
        node.removeAttribute(attribute.name);
        continue;
      }
      if (/(?:fill|stroke|filter|clip-path|mask|cursor)/i.test(name) && /url\(/i.test(value)) {
        node.removeAttribute(attribute.name);
      }
    }
  });
}

async function renderElementToCanvas(element: HTMLElement, removeImageResources = false): Promise<HTMLCanvasElement> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("إنشاء ملف PDF متاح من المتصفح فقط.");
  }
  await waitForImages(element);
  if (document.fonts?.ready) await document.fonts.ready;

  const rect = element.getBoundingClientRect();
  const width = Math.ceil(Math.max(rect.width, element.scrollWidth));
  const height = Math.ceil(Math.max(rect.height, element.scrollHeight));
  if (width < 20 || height < 20) throw new Error("تعذر تجهيز معاينة الفاتورة للطباعة.");

  const clone = element.cloneNode(true) as HTMLElement;
  const sourceElements = [element, ...Array.from(element.querySelectorAll("*"))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll("*"))];
  sourceElements.forEach((source, index) => {
    const target = cloneElements[index];
    if (target) applyComputedStyles(source, target);
  });
  clone.style.setProperty("display", "block", "important");
  clone.style.setProperty("width", width + "px", "important");
  clone.style.setProperty("max-width", "none", "important");
  clone.style.setProperty("margin", "0", "important");
  clone.style.setProperty("box-sizing", "border-box", "important");
  // In the strict retry, strip every image/media/CSS resource before serialization.
  // Do not fetch or inline any image in this path: a failed CORS fetch or SVG resource
  // can otherwise taint the rasterized foreignObject again.
  if (removeImageResources) removeUnsafeImageResources(clone);
  else await inlineOrRemoveExternalImages(clone);

  const wrapper = document.createElementNS(XHTML_NS, "div");
  wrapper.setAttribute("xmlns", XHTML_NS);
  wrapper.setAttribute("style", "width:" + width + "px;min-height:" + height + "px;background:#fff;overflow:hidden;");
  wrapper.appendChild(clone);
  const markup = new XMLSerializer().serializeToString(wrapper);
  const svg = '<svg xmlns="' + SVG_NS + '" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + " " + height + '"><foreignObject x="0" y="0" width="100%" height="100%">' + markup + "</foreignObject></svg>";
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = svgUrl;
    await image.decode();
    const scale = Math.min(1.5, 12000 / height, 1800 / width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width * scale));
    canvas.height = Math.max(1, Math.ceil(height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("تعذر إنشاء صورة الفاتورة.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

async function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error("تعذر ضغط صفحات ملف PDF.")), "image/jpeg", 0.88);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function buildPdf(pages: Array<{ jpeg: Uint8Array; width: number; height: number }>, pixelsPerPoint: number): Blob {
  const objectCount = 2 + pages.length * 3;
  const objects: Uint8Array[] = new Array(objectCount + 1);
  const pageIds = pages.map((_, index) => 3 + index * 3);
  objects[1] = encodeText("<< /Type /Catalog /Pages 2 0 R >>");
  objects[2] = encodeText("<< /Type /Pages /Kids [" + pageIds.map((id) => id + " 0 R").join(" ") + "] /Count " + pages.length + " >>");

  pages.forEach((page, index) => {
    const pageId = 3 + index * 3;
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    const displayWidth = PDF_PAGE_WIDTH - PDF_MARGIN * 2;
    const displayHeight = Math.min(PDF_PAGE_HEIGHT - PDF_MARGIN * 2, page.height / pixelsPerPoint);
    const displayY = PDF_PAGE_HEIGHT - PDF_MARGIN - displayHeight;
    const content = "q " + displayWidth.toFixed(2) + " 0 0 " + displayHeight.toFixed(2) + " " + PDF_MARGIN + " " + displayY.toFixed(2) + " cm /Im0 Do Q";
    objects[pageId] = encodeText(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PDF_PAGE_WIDTH + " " + PDF_PAGE_HEIGHT +
      "] /Resources << /XObject << /Im0 " + imageId + " 0 R >> >> /Contents " + contentId + " 0 R >>"
    );
    objects[imageId] = joinBytes([
      encodeText("<< /Type /XObject /Subtype /Image /Width " + page.width + " /Height " + page.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + page.jpeg.byteLength + " >>\nstream\n"),
      page.jpeg,
      encodeText("\nendstream")
    ]);
    const contentBytes = encodeText(content);
    objects[contentId] = joinBytes([
      encodeText("<< /Length " + contentBytes.byteLength + " >>\nstream\n"),
      contentBytes,
      encodeText("\nendstream")
    ]);
  });

  const chunks: Uint8Array[] = [encodeText("%PDF-1.4\n")];
  const offsets = new Array(objectCount + 1).fill(0);
  let byteOffset = chunks[0].byteLength;
  for (let id = 1; id <= objectCount; id += 1) {
    const start = encodeText(id + " 0 obj\n");
    const end = encodeText("\nendobj\n");
    offsets[id] = byteOffset;
    chunks.push(start, objects[id], end);
    byteOffset += start.byteLength + objects[id].byteLength + end.byteLength;
  }
  const xrefOffset = byteOffset;
  let xref = "xref\n0 " + (objectCount + 1) + "\n0000000000 65535 f \n";
  for (let id = 1; id <= objectCount; id += 1) {
    xref += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
  }
  xref += "trailer\n<< /Size " + (objectCount + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  chunks.push(encodeText(xref));
  const blobParts = chunks.map((part) => {
    const buffer = new ArrayBuffer(part.byteLength);
    new Uint8Array(buffer).set(part);
    return buffer;
  });
  return new Blob(blobParts, { type: "application/pdf" });
}

function isCanvasSecurityError(error: unknown): boolean {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name || "") : "";
  const message = error instanceof Error ? error.message : String(error || "");
  const detail = [message, String(error || "")].join(" ");
  return name === "SecurityError" || /tainted|origin-clean|insecure canvas|cross-origin.*canvas|canvas.*cross-origin|toBlob.*security/i.test(detail);
}

async function buildPdfFromCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  const pageContentWidth = PDF_PAGE_WIDTH - PDF_MARGIN * 2;
  const pixelsPerPoint = canvas.width / pageContentWidth;
  const pagePixelHeight = Math.max(1, Math.floor((PDF_PAGE_HEIGHT - PDF_MARGIN * 2) * pixelsPerPoint));
  const pages: Array<{ jpeg: Uint8Array; width: number; height: number }> = [];

  for (let top = 0; top < canvas.height; top += pagePixelHeight) {
    const pageHeight = Math.min(pagePixelHeight, canvas.height - top);
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = canvas.width;
    pageCanvas.height = pageHeight;
    const context = pageCanvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("تعذر تجهيز صفحة PDF.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    context.drawImage(canvas, 0, top, canvas.width, pageHeight, 0, 0, canvas.width, pageHeight);
    pages.push({ jpeg: await canvasToJpeg(pageCanvas), width: pageCanvas.width, height: pageCanvas.height });
  }

  return buildPdf(pages, pixelsPerPoint);
}

export async function createInvoicePdf(element: HTMLElement): Promise<Blob> {
  try {
    return await buildPdfFromCanvas(await renderElementToCanvas(element));
  } catch (error) {
    if (!isCanvasSecurityError(error)) throw error;
    // Retry with a strict image-free clone; this also strips nested canvases and CSS/SVG resource URLs.
    return buildPdfFromCanvas(await renderElementToCanvas(element, true));
  }
}


/** Create and download a PDF from the rendered invoice element without opening the browser print dialog. */
export async function downloadInvoicePdf(element: HTMLElement, fileName: string): Promise<void> {
  if (!element || !element.textContent?.trim()) throw new Error("لم يتم العثور على محتوى الفاتورة لإنشاء PDF.");
  const blob = await createInvoicePdf(element);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const safeName = Array.from(fileName || "invoice", (character) => "\\\\/:*?\\\"<>|".includes(character) ? "-" : character).join("");
  link.download = (safeName.toLowerCase().endsWith(".pdf") ? safeName.slice(0, -4) : safeName) + ".pdf";
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
