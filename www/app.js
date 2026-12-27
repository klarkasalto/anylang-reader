(function () {
  "use strict";

  const DB_NAME = "chitalka";
  const DB_VER = 1;
  const STORE_META = "meta";
  const STORE_CONTENT = "content";

  const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]+/g;
  const SENTENCE_RE = /[.!?…]/;

  const ACCENTS = { "á": "a", "à": "a", "ä": "a", "â": "a", "ã": "a", "é": "e", "è": "e", "ë": "e", "ê": "e", "í": "i", "ì": "i", "ï": "i", "î": "i", "ó": "o", "ò": "o", "ö": "o", "ô": "o", "õ": "o", "ú": "u", "ù": "u", "ü": "u", "û": "u", "ñ": "n", "ç": "c" };

  const SAMPLE = {
    title: "Don Quijote de la Mancha",
    author: "Miguel de Cervantes",
    paragraphs: [
      { t: "En un lugar de la Mancha, de cuyo nombre no quiero acordarme, no ha mucho tiempo que vivía un hidalgo de los de lanza en astillero, adarga antigua, rocín flaco y galgo corredor.", h: false },
      { t: "Una olla de algo más vaca que carnero, salpicón las más noches, duelos y quebrantos los sábados, lentejas los viernes, algún palomino de añadidura los domingos, consumían las tres partes de su hacienda.", h: false },
      { t: "El resto della concluían sayo de velarte, calzas de velludo para las fiestas, con sus pantuflos de lo mesmo, y los días de entresemana se honraba con su vellorí de lo más fino.", h: false },
      { t: "Tenía en su casa una ama que pasaba de los cuarenta, y una sobrina que no llegaba a los veinte, y un mozo de campo y plaza que así ensillaba el rocín como tomaba la podadera.", h: false },
      { t: "Frisaba la edad de nuestro hidalgo con los cincuenta años. Era de complexión recia, seco de carnes, enjuto de rostro, gran madrugador y amigo de la caza.", h: false },
      { t: "Quieren decir que tenía el sobrenombre de Quijada, o Quesada, que en esto hay alguna diferencia en los autores que deste caso escriben, aunque por conjeturas verosímiles se deja entender que se llamaba Quejana.", h: false }
    ]
  };

  const el = {
    library: document.getElementById("library"),
    reader: document.getElementById("reader"),
    content: document.getElementById("content"),
    bookList: document.getElementById("bookList"),
    emptyState: document.getElementById("emptyState"),
    addBookBtn: document.getElementById("addBookBtn"),
    fileInput: document.getElementById("fileInput"),
    readerTitle: document.getElementById("readerTitle"),
    backBtn: document.getElementById("backBtn"),
    progressBar: document.getElementById("progressBar"),
    menuBtn: document.getElementById("menuBtn"),
    settings: document.getElementById("settings"),
    fontDec: document.getElementById("fontDec"),
    fontInc: document.getElementById("fontInc"),
    fontValue: document.getElementById("fontValue"),
    lineDec: document.getElementById("lineDec"),
    lineInc: document.getElementById("lineInc"),
    lineValue: document.getElementById("lineValue"),
    sheet: document.getElementById("sheet"),
    wWord: document.getElementById("wWord"),
    wPos: document.getElementById("wPos"),
    wOffline: document.getElementById("wOffline"),
    wContext: document.getElementById("wContext"),
    wTranslation: document.getElementById("wTranslation"),
    speakBtn: document.getElementById("speakBtn"),
    copyBtn: document.getElementById("copyBtn"),
    saveWordBtn: document.getElementById("saveWordBtn"),
    savedBtn: document.getElementById("savedBtn"),
    savedWords: document.getElementById("savedWords"),
    savedList: document.getElementById("savedList"),
    closeSavedBtn: document.getElementById("closeSavedBtn"),
    toast: document.getElementById("toast"),
    loading: document.getElementById("loading")
  };

  const state = {
    books: [],
    book: null,
    paragraphs: [],
    paraEls: [],
    rendered: 0,
    activeEl: null,
    cur: null,
    trToken: 0,
    dictCache: {},
    saveTimer: null,
    settings: { theme: "dark", fontSize: 20, lineHeight: 1.6 }
  };

  // ---------- storage ----------

  function accentFold(s) {
    let out = "";
    for (const ch of s) out += ACCENTS[ch] || ch;
    return out;
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORE_CONTENT)) db.createObjectStore(STORE_CONTENT, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function dbGetAll(store) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function dbGet(store, id) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(id);
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function dbPut(store, value) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function dbDelete(store, id) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(id);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function getPositions() { return loadJSON("chitalka.positions", {}); }
  function getSavedWords() { return loadJSON("chitalka.words", []); }

  // ---------- dictionary ----------

  const DICT = window.ESRU || {};
  const DICT_FOLD = {};
  for (const key in DICT) {
    const entry = DICT[key];
    if (entry && entry.t) DICT_FOLD[accentFold(key)] = key;
  }

  function lemmas(word) {
    const w = accentFold(word.toLowerCase()).replace(/[^a-z]/g, "");
    const out = [w];
    if (w.endsWith("s")) out.push(w.slice(0, -1));
    if (w.endsWith("es")) out.push(w.slice(0, -2));
    if (w.endsWith("ando")) out.push(w.slice(0, -4) + "ar");
    if (w.endsWith("iendo")) { out.push(w.slice(0, -6) + "er"); out.push(w.slice(0, -6) + "ir"); }
    if (w.endsWith("ado")) out.push(w.slice(0, -3) + "ar");
    if (w.endsWith("ido")) { out.push(w.slice(0, -3) + "er"); out.push(w.slice(0, -3) + "ir"); }
    const endings = [
      ["o", "ar"], ["o", "er"], ["o", "ir"], ["as", "ar"], ["es", "er"], ["es", "ir"],
      ["a", "ar"], ["e", "er"], ["e", "ir"], ["an", "ar"], ["en", "er"], ["en", "ir"],
      ["amos", "ar"], ["emos", "er"], ["imos", "ir"], ["ais", "ar"], ["eis", "er"], ["is", "ir"],
      ["aron", "ar"], ["ieron", "er"], ["ieron", "ir"], ["aba", "ar"], ["ia", "er"], ["ia", "ir"],
      ["ian", "er"], ["ian", "ir"], ["io", "er"], ["io", "ir"]
    ];
    for (const pair of endings) {
      const suf = pair[0];
      if (w.endsWith(suf) && w.length > suf.length) out.push(w.slice(0, -suf.length) + pair[1]);
    }
    return out;
  }

  function lookupOffline(word) {
    const list = lemmas(word);
    for (const cand of list) {
      const key = DICT_FOLD[cand];
      if (key) return { word: key, entry: DICT[key] };
    }
    return null;
  }

  // ---------- translation ----------

  async function translateOnline(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return "";
    const cacheKey = "tr:" + trimmed;
    if (state.dictCache[cacheKey]) return state.dictCache[cacheKey];

    let result = "";
    try {
      const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=es&tl=ru&dt=t&q=" + encodeURIComponent(trimmed);
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[0])) {
          result = data[0].map(function (seg) { return seg && seg[0] ? seg[0] : ""; }).join("");
        }
      }
    } catch (e) {}

    if (!result) {
      try {
        const url2 = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(trimmed) + "&langpair=es|ru";
        const res2 = await fetch(url2);
        const data2 = await res2.json();
        if (data2 && data2.responseData && data2.responseData.translatedText) {
          result = data2.responseData.translatedText;
        }
      } catch (e) {}
    }

    result = (result || "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
    if (result) state.dictCache[cacheKey] = result;
    return result;
  }

  // ---------- helpers ----------

  function showScreen(name) {
    el.library.classList.toggle("active", name === "library");
    el.reader.classList.toggle("active", name === "reader");
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.remove("show"); }, 2200);
  }

  function showLoading(on) {
    el.loading.classList.toggle("hidden", !on);
  }

  function stripExt(name) {
    return name.replace(/\.[^.]+$/, "");
  }

  function newId() {
    return "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function sentenceAt(text, index) {
    let start = 0;
    let end = text.length;
    for (let i = Math.min(index, text.length) - 1; i >= 0; i--) {
      if (SENTENCE_RE.test(text[i]) || text[i] === "\n") { start = i + 1; break; }
    }
    for (let i = index; i < text.length; i++) {
      if (SENTENCE_RE.test(text[i])) { end = i + 1; break; }
    }
    const s = text.slice(start, end).replace(/\s+/g, " ").trim();
    return s || text.trim();
  }

  // ---------- library ----------

  async function loadLibrary() {
    state.books = await dbGetAll(STORE_META);
    renderLibrary();
  }

  function renderLibrary() {
    el.bookList.innerHTML = "";
    const books = state.books.slice().sort(function (a, b) { return b.added - a.added; });
    el.emptyState.classList.toggle("hidden", books.length > 0);
    books.forEach(function (b) {
      const card = document.createElement("div");
      card.className = "book-card";
      const cover = document.createElement("div");
      cover.className = "book-cover";
      cover.textContent = "📖";
      const info = document.createElement("div");
      info.className = "book-info";
      const title = document.createElement("div");
      title.className = "book-title";
      title.textContent = b.title;
      const meta = document.createElement("div");
      meta.className = "book-meta";
      meta.textContent = (b.author ? b.author + " · " : "") + (b.count || 0) + " абз.";
      info.appendChild(title);
      info.appendChild(meta);
      const del = document.createElement("button");
      del.className = "book-del";
      del.textContent = "✕";
      card.appendChild(cover);
      card.appendChild(info);
      card.appendChild(del);
      card.addEventListener("click", function (e) {
        if (e.target === del) return;
        openBook(b.id);
      });
      del.addEventListener("click", async function (e) {
        e.stopPropagation();
        if (!confirm("Удалить книгу «" + b.title + "»?")) return;
        await dbDelete(STORE_META, b.id);
        await dbDelete(STORE_CONTENT, b.id);
        await loadLibrary();
      });
      el.bookList.appendChild(card);
    });
  }

  async function addBookToLibrary(book) {
    const id = newId();
    await dbPut(STORE_META, {
      id: id,
      title: book.title || "Без названия",
      author: book.author || "",
      kind: book.kind || "txt",
      count: book.paragraphs.length,
      added: Date.now()
    });
    await dbPut(STORE_CONTENT, { id: id, paragraphs: book.paragraphs });
    return id;
  }

  function parseTxt(text) {
    const normalized = text.replace(/\r\n?/g, "\n");
    const hasBlank = /\n[ \t]*\n/.test(normalized);
    const chunks = hasBlank ? normalized.split(/\n[ \t]*\n+/) : normalized.split("\n");
    const paragraphs = [];
    chunks.forEach(function (chunk) {
      const t = chunk.replace(/\s+/g, " ").trim();
      if (t) paragraphs.push({ t: t, h: false });
    });
    return paragraphs;
  }

  async function importFile(file) {
    const name = file.name || "";
    const isEpub = /\.epub$/i.test(name) || file.type === "application/epub+zip";
    showLoading(true);
    try {
      let book;
      if (isEpub) {
        const buf = await file.arrayBuffer();
        book = await window.BookParser.parseEpub(buf);
        book.kind = "epub";
      } else {
        const text = await file.text();
        book = {
          title: stripExt(name) || "Без названия",
          author: "",
          kind: "txt",
          paragraphs: parseTxt(text)
        };
      }
      if (!book.paragraphs.length) throw new Error("В файле не найден текст");
      const id = await addBookToLibrary(book);
      await loadLibrary();
      showLoading(false);
      openBook(id);
      toast("Книга добавлена: " + book.paragraphs.length + " абз.");
    } catch (err) {
      showLoading(false);
      toast("Ошибка: " + (err.message || err));
    }
  }

  // ---------- reader ----------

  function tokenize(target, text, index) {
    WORD_RE.lastIndex = 0;
    let last = 0;
    let m;
    while ((m = WORD_RE.exec(text))) {
      if (m.index > last) target.appendChild(document.createTextNode(text.slice(last, m.index)));
      const span = document.createElement("span");
      span.className = "w";
      span.textContent = m[0];
      span.dataset.p = index;
      span.dataset.o = m.index;
      target.appendChild(span);
      last = WORD_RE.lastIndex;
    }
    if (last < text.length) target.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderMore(count) {
    const end = Math.min(state.paragraphs.length, state.rendered + count);
    const frag = document.createDocumentFragment();
    for (let i = state.rendered; i < end; i++) {
      const p = state.paragraphs[i];
      const node = document.createElement(p.h ? "h2" : "p");
      node.dataset.p = i;
      tokenize(node, p.t, i);
      state.paraEls[i] = node;
      frag.appendChild(node);
    }
    el.content.appendChild(frag);
    state.rendered = end;
  }

  async function openBook(id) {
    showLoading(true);
    try {
      const metaRec = state.books.filter(function (b) { return b.id === id; })[0];
      const contentRec = await dbGet(STORE_CONTENT, id);
      if (!contentRec) throw new Error("Книга не найдена");
      state.book = metaRec;
      state.paragraphs = contentRec.paragraphs;
      state.paraEls = [];
      state.rendered = 0;
      el.content.innerHTML = "";
      el.content.scrollTop = 0;
      el.readerTitle.textContent = metaRec.title + (metaRec.author ? " · " + metaRec.author : "");
      showScreen("reader");
      const pos = Math.min((getPositions()[id] || 0), state.paragraphs.length - 1);
      renderMore(Math.max(140, Math.min(state.paragraphs.length, pos + 60)));
      requestAnimationFrame(function () {
        const node = state.paraEls[pos];
        el.content.scrollTop = node ? Math.max(0, node.offsetTop - 8) : 0;
        onScroll();
      });
    } catch (err) {
      toast("Ошибка: " + (err.message || err));
    }
    showLoading(false);
  }

  function currentParaIndex() {
    const top = el.content.scrollTop;
    let lo = 0;
    let hi = state.paraEls.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const node = state.paraEls[mid];
      if (node && node.offsetTop <= top + 12) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  }

  function scheduleSavePosition() {
    if (!state.book) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      const positions = getPositions();
      positions[state.book.id] = currentParaIndex();
      saveJSON("chitalka.positions", positions);
    }, 600);
  }

  let scrollPending = false;
  function onScroll() {
    if (!state.book) return;
    if (el.content.scrollTop + el.content.clientHeight >= el.content.scrollHeight - 900 && state.rendered < state.paragraphs.length) {
      renderMore(160);
    }
    const max = el.content.scrollHeight - el.content.clientHeight;
    el.progressBar.style.width = (max > 0 ? Math.min(100, (el.content.scrollTop / max) * 100) : 0) + "%";
    scheduleSavePosition();
  }

  el.content.addEventListener("scroll", function () {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(function () { scrollPending = false; onScroll(); });
  });

  el.content.addEventListener("click", function (e) {
    const span = e.target.closest(".w");
    if (span) showTranslation(span);
  });

  // ---------- translation sheet ----------

  let sheetGuard = 0;

  function openSheet() {
    el.sheet.classList.remove("hidden");
  }

  function closeSheet() {
    el.sheet.classList.add("hidden");
  }

  async function showTranslation(span) {
    const p = parseInt(span.dataset.p, 10);
    const o = parseInt(span.dataset.o, 10);
    const para = state.paragraphs[p];
    if (!para) return;
    const word = span.textContent;
    const context = sentenceAt(para.t, o);

    if (state.activeEl) state.activeEl.classList.remove("active");
    span.classList.add("active");
    state.activeEl = span;

    state.cur = { word: word, context: context, pos: "", ru: "" };
    el.wWord.textContent = word;
    el.wPos.textContent = "";
    el.wContext.textContent = context;
    el.wTranslation.textContent = "Перевод…";
    el.wTranslation.classList.add("loading-text");

    const off = lookupOffline(word);
    el.wOffline.innerHTML = "";
    if (off && off.entry.t) {
      el.wPos.textContent = off.entry.pos || "";
      const meaning = document.createElement("div");
      meaning.className = "meaning";
      meaning.textContent = off.entry.t;
      el.wOffline.appendChild(meaning);
      state.cur.ru = off.entry.t;
      state.cur.pos = off.entry.pos || "";
    } else {
      const note = document.createElement("div");
      note.className = "meaning";
      note.style.color = "var(--muted)";
      note.textContent = "нет в оффлайн-словаре — переводим онлайн…";
      el.wOffline.appendChild(note);
    }

    openSheet();

    const token = ++state.trToken;

    if (!off) {
      const wordTrans = await translateOnline(word);
      if (token !== state.trToken) return;
      if (wordTrans) {
        el.wOffline.innerHTML = "";
        const meaning = document.createElement("div");
        meaning.className = "meaning";
        meaning.textContent = wordTrans;
        el.wOffline.appendChild(meaning);
        state.cur.ru = wordTrans;
      } else {
        el.wOffline.innerHTML = "";
        const note = document.createElement("div");
        note.className = "meaning";
        note.style.color = "var(--muted)";
        note.textContent = "перевод недоступен (нужен интернет)";
        el.wOffline.appendChild(note);
      }
    }

    const phraseTrans = await translateOnline(context);
    if (token !== state.trToken) return;
    el.wTranslation.classList.remove("loading-text");
    el.wTranslation.textContent = phraseTrans || "Не удалось перевести (проверьте интернет)";
  }

  el.sheet.addEventListener("click", function (e) {
    if (e.target.closest("[data-close]")) closeSheet();
  });

  el.speakBtn.addEventListener("click", function () {
    if (!state.cur || !window.speechSynthesis) return;
    const utter = new SpeechSynthesisUtterance(state.cur.word);
    utter.lang = "es-ES";
    utter.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  });

  el.copyBtn.addEventListener("click", async function () {
    if (!state.cur) return;
    const text = state.cur.word + "\n" + state.cur.context + "\n" + el.wTranslation.textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast("Скопировано");
    } catch (e) {
      toast("Не удалось скопировать");
    }
  });

  el.saveWordBtn.addEventListener("click", function () {
    if (!state.cur) return;
    const words = getSavedWords();
    const exists = words.some(function (w) { return w.es.toLowerCase() === state.cur.word.toLowerCase(); });
    if (exists) { toast("Уже в словаре"); return; }
    words.unshift({ es: state.cur.word, ru: state.cur.ru || el.wTranslation.textContent, pos: state.cur.pos, added: Date.now() });
    saveJSON("chitalka.words", words);
    toast("Добавлено в словарь ★");
  });

  // ---------- saved words ----------

  function renderSavedWords() {
    const words = getSavedWords();
    el.savedList.innerHTML = "";
    if (!words.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Словарь пуст. Нажимайте «В словарь ★» при переводе.";
      el.savedList.appendChild(empty);
      return;
    }
    words.forEach(function (w, i) {
      const item = document.createElement("div");
      item.className = "saved-item";
      const left = document.createElement("div");
      const es = document.createElement("div");
      es.className = "saved-word";
      es.textContent = w.es;
      const ru = document.createElement("div");
      ru.className = "saved-trans";
      ru.textContent = (w.pos ? w.pos + " " : "") + (w.ru || "");
      left.appendChild(es);
      left.appendChild(ru);
      const del = document.createElement("button");
      del.className = "saved-del";
      del.textContent = "✕";
      del.addEventListener("click", function () {
        const list = getSavedWords();
        list.splice(i, 1);
        saveJSON("chitalka.words", list);
        renderSavedWords();
      });
      item.appendChild(left);
      item.appendChild(del);
      el.savedList.appendChild(item);
    });
  }

  el.savedBtn.addEventListener("click", function () {
    renderSavedWords();
    el.savedWords.classList.remove("hidden");
  });

  const favoritesButton = document.getElementById("favoritesBtn");
  if (favoritesButton) {
    favoritesButton.addEventListener("click", function () {
      const favoriteFilter = document.querySelector('.level-btn[data-level="favorites"]');
      if (favoriteFilter) favoriteFilter.click();
    });
  }

  el.savedWords.addEventListener("click", function (e) {
    if (e.target.closest("[data-close-saved]")) el.savedWords.classList.add("hidden");
  });

  // ---------- settings ----------

  function applySettings() {
    document.body.dataset.theme = state.settings.theme;
    document.documentElement.style.setProperty("--text-size", state.settings.fontSize + "px");
    document.documentElement.style.setProperty("--line-height", state.settings.lineHeight);
    el.fontValue.textContent = state.settings.fontSize;
    el.lineValue.textContent = state.settings.lineHeight.toFixed(1);
    document.querySelectorAll(".swatch").forEach(function (s) {
      s.classList.toggle("selected", s.dataset.theme === state.settings.theme);
    });
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", state.settings.theme === "dark" ? "#1b1712" : state.settings.theme === "sepia" ? "#f0e6d2" : "#f6f3ee");
    }
    saveJSON("chitalka.settings", state.settings);
  }

  function withPositionPreserved(fn) {
    const idx = state.book ? currentParaIndex() : 0;
    fn();
    if (state.book) {
      requestAnimationFrame(function () {
        const node = state.paraEls[idx];
        if (node) el.content.scrollTop = Math.max(0, node.offsetTop - 8);
      });
    }
  }

  el.fontInc.addEventListener("click", function () {
    withPositionPreserved(function () {
      state.settings.fontSize = Math.min(34, state.settings.fontSize + 2);
      applySettings();
    });
  });
  el.fontDec.addEventListener("click", function () {
    withPositionPreserved(function () {
      state.settings.fontSize = Math.max(14, state.settings.fontSize - 2);
      applySettings();
    });
  });
  el.lineInc.addEventListener("click", function () {
    withPositionPreserved(function () {
      state.settings.lineHeight = Math.min(2.4, Math.round((state.settings.lineHeight + 0.1) * 10) / 10);
      applySettings();
    });
  });
  el.lineDec.addEventListener("click", function () {
    withPositionPreserved(function () {
      state.settings.lineHeight = Math.max(1.2, Math.round((state.settings.lineHeight - 0.1) * 10) / 10);
      applySettings();
    });
  });

  document.querySelectorAll(".swatch").forEach(function (s) {
    s.addEventListener("click", function () {
      state.settings.theme = s.dataset.theme;
      applySettings();
    });
  });

  el.menuBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    el.settings.classList.toggle("hidden");
  });

  document.addEventListener("click", function (e) {
    if (!el.settings.classList.contains("hidden") && !e.target.closest("#settings") && e.target !== el.menuBtn) {
      el.settings.classList.add("hidden");
    }
  });

  // ---------- navigation ----------

  el.backBtn.addEventListener("click", function () {
    leaveReader();
  });

  function leaveReader() {
    if (state.book) {
      const positions = getPositions();
      positions[state.book.id] = currentParaIndex();
      saveJSON("chitalka.positions", positions);
    }
    closeSheet();
    el.settings.classList.add("hidden");
    state.activeEl = null;
    showScreen("library");
    renderLibrary();
  }

  let deviceApp = null;

  function handleDeviceBack() {
    if (!el.sheet.classList.contains("hidden")) {
      closeSheet();
      return;
    }
    if (!el.settings.classList.contains("hidden")) {
      el.settings.classList.add("hidden");
      return;
    }
    if (el.reader.classList.contains("active")) {
      leaveReader();
      return;
    }
    if (deviceApp && typeof deviceApp.exitApp === "function") {
      deviceApp.exitApp();
    }
  }

  // Capacitor App plugin handles the physical Android back button.
  // registerPlugin is available from the Capacitor bridge without a bundler.
  try {
    const appPlugin = window.Capacitor && window.Capacitor.registerPlugin
      ? window.Capacitor.registerPlugin("App")
      : null;
    deviceApp = appPlugin;
    if (deviceApp) deviceApp.addListener("backButton", handleDeviceBack);
  } catch (error) {
    // Browser builds do not have the native App plugin.
  }

  el.addBookBtn.addEventListener("click", function () { el.fileInput.click(); });

  el.fileInput.addEventListener("change", function () {
    const file = el.fileInput.files && el.fileInput.files[0];
    if (file) importFile(file);
    el.fileInput.value = "";
  });

  // ---------- init ----------

  async function seedSample() {
    if (localStorage.getItem("chitalka.seeded")) return;
    await addBookToLibrary({ title: SAMPLE.title, author: SAMPLE.author, kind: "sample", paragraphs: SAMPLE.paragraphs });
    localStorage.setItem("chitalka.seeded", "1");
  }

  async function init() {
    state.settings = Object.assign(state.settings, loadJSON("chitalka.settings", {}));
    applySettings();
    try {
      await seedSample();
      await loadLibrary();
    } catch (err) {
      toast("Ошибка хранилища: " + (err.message || err));
    }
    showScreen("library");
  }

  window.ChitalkaAPI = {
    addRemoteBook: async function (book) {
      showLoading(true);
      try {
        const id = await addBookToLibrary(book);
        await loadLibrary();
        await openBook(id);
      } finally {
        showLoading(false);
      }
    },
    toast: toast
  };

  init();
})();
