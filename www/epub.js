(function () {
  "use strict";

  const decoder = new TextDecoder("utf-8");

  function decode(bytes) {
    return decoder.decode(bytes);
  }

  async function inflateRaw(data) {
    if (typeof DecompressionStream === "function") {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    throw new Error("Устройство не поддерживает распаковку EPUB");
  }

  async function unzip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    let eocd = -1;
    const minPos = Math.max(0, bytes.length - 65558);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("Это не ZIP/EPUB файл");

    const count = view.getUint16(eocd + 10, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    const entries = {};
    let p = cdOffset;
    for (let i = 0; i < count; i++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const method = view.getUint16(p + 10, true);
      const compSize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const localOffset = view.getUint32(p + 42, true);
      const name = decode(bytes.subarray(p + 46, p + 46 + nameLen));
      entries[name] = { method, compSize, localOffset };
      p += 46 + nameLen + extraLen + commentLen;
    }

    async function extract(name) {
      const e = entries[name];
      if (!e) return null;
      const lo = e.localOffset;
      if (view.getUint32(lo, true) !== 0x04034b50) throw new Error("Повреждён ZIP");
      const lnameLen = view.getUint16(lo + 26, true);
      const lextraLen = view.getUint16(lo + 28, true);
      const start = lo + 30 + lnameLen + lextraLen;
      const comp = bytes.subarray(start, start + e.compSize);
      if (e.method === 0) return comp;
      if (e.method === 8) return await inflateRaw(comp);
      throw new Error("Неподдерживаемый способ сжатия");
    }

    return { entries, extract };
  }

  function normalizePath(path) {
    const parts = path.split("/");
    const out = [];
    for (const part of parts) {
      if (part === "" || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    return out.join("/");
  }

  function extractParagraphs(doc) {
    const selector = "h1,h2,h3,h4,h5,h6,p,blockquote,li";
    const nodes = doc.querySelectorAll(selector);
    const result = [];
    const seen = new Set();
    nodes.forEach(function (el) {
      if (el.querySelector(selector)) return;
      const text = el.textContent.replace(/\s+/g, " ").trim();
      if (!text) return;
      const heading = /^h[1-6]$/i.test(el.tagName);
      const key = (heading ? "#" : "") + text;
      if (seen.has(key)) return;
      seen.add(key);
      result.push({ t: text, h: heading });
    });
    if (!result.length) {
      const body = doc.body || doc.documentElement;
      if (body) {
        const text = body.textContent.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
        if (text) {
          text.split(/\n{2,}/).forEach(function (chunk) {
            const t = chunk.replace(/\s+/g, " ").trim();
            if (t) result.push({ t: t, h: false });
          });
        }
      }
    }
    return result;
  }

  async function parseEpub(arrayBuffer) {
    const zip = await unzip(arrayBuffer);
    const parser = new DOMParser();
    const containerBytes = await zip.extract("META-INF/container.xml");
    if (!containerBytes) throw new Error("EPUB без container.xml");
    const containerXml = decode(containerBytes);
    const rootMatch = containerXml.match(/full-path="([^"]+)"/i);
    if (!rootMatch) throw new Error("Не найден OPF-файл");
    const opfPath = rootMatch[1];
    const baseDir = opfPath.indexOf("/") >= 0 ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
    const opfBytes = await zip.extract(opfPath);
    const opf = parser.parseFromString(decode(opfBytes), "application/xml");

    const meta = function (tag) {
      const el = opf.getElementsByTagNameNS("*", tag)[0];
      return el ? el.textContent.trim() : "";
    };
    const title = meta("title") || "Без названия";
    const author = meta("creator") || "";

    const items = {};
    const manifestItems = opf.getElementsByTagNameNS("*", "item");
    for (let i = 0; i < manifestItems.length; i++) {
      const it = manifestItems[i];
      items[it.getAttribute("id")] = it.getAttribute("href");
    }

    const spine = [];
    const refs = opf.getElementsByTagNameNS("*", "itemref");
    for (let i = 0; i < refs.length; i++) {
      const href = items[refs[i].getAttribute("idref")];
      if (href) spine.push(decodeURIComponent(href.split("#")[0]));
    }

    let files = spine;
    if (!files.length) {
      files = Object.keys(items)
        .map(function (k) { return items[k]; })
        .filter(function (h) { return /\.x?html?$/i.test(h); });
    }

    const paragraphs = [];
    for (const href of files) {
      const full = normalizePath(baseDir + href);
      let bytes;
      try {
        bytes = await zip.extract(full);
      } catch (err) {
        bytes = null;
      }
      if (!bytes) continue;
      const doc = parser.parseFromString(decode(bytes), "text/html");
      const paras = extractParagraphs(doc);
      paras.forEach(function (pp) { paragraphs.push(pp); });
    }

    if (!paragraphs.length) throw new Error("В EPUB не найден текст");
    return { title: title, author: author, paragraphs: paragraphs };
  }

  window.BookParser = { parseEpub: parseEpub, unzip: unzip };
})();
