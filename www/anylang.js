(function () {
  "use strict";

  const FALLBACK = [
    ["Дон Кихот", "Мигель де Сервантес", "B1", "/ru/books/es/don-kihot/read", "890"],
    ["Преступление и наказание", "Федор Достоевский", "A2", "/ru/books/es/prestuplenie-i-nakazanie/read", "464"],
    ["Туман", "Мигель де Унамуно", "A1", "/ru/books/es/tuman/read", "160"],
    ["Остров сокровищ", "Роберт Луис Стивенсон", "A2", "/ru/books/es/ostrov-sokrovishch/read", "211"],
    ["Дом Бернарды Альбы", "Федерико Гарсиа Лорка", "B1", "/ru/books/es/dom-bernardy-alby/read", "42"],
    ["Фортуната и Хасинта", "Бенито Перес Гальдос", "A2", "/ru/books/es/fortunata-i-hasinta/read", "965"],
    ["Тётя Тула", "Мигель де Унамуно", "A1", "/ru/books/es/tetya-tula/read", "90"],
    ["Беккер для детей", "Густаво Адольфо Беккер", "A2", "/ru/books/es/bekker-dlya-detey/read", "34"],
    ["Шоколад на крутом кипятке", "Лаура Эскивель", "B1", "/ru/book-summaries/es/shokolad-na-krutom-kipyatke/read", "8"]
  ].map(function (x) {
    return { title: x[0], author: x[1], level: x[2], path: x[3], count: x[4] };
  });

  let books = FALLBACK.slice();
  let level = "all";
  const list = document.getElementById("anylangList");
  const status = document.getElementById("anylangStatus");
  const FAVORITES_KEY = "anylang.favoriteBooks";

  function getFavorites() {
    try { return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]"); }
    catch (error) { return []; }
  }

  function isFavorite(book) {
    return getFavorites().some(function (path) { return path === book.path; });
  }

  function toggleFavorite(book) {
    const favorites = getFavorites();
    const index = favorites.indexOf(book.path);
    if (index >= 0) favorites.splice(index, 1);
    else favorites.push(book.path);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    render();
  }

  function escapeText(s) {
    return (s || "").replace(/\s+/g, " ").trim();
  }

  function render() {
    list.innerHTML = "";
    const filtered = books.filter(function (book) {
      return level === "favorites" ? isFavorite(book) : level === "all" || book.level === level;
    });
    if (!filtered.length) {
      list.innerHTML = '<div class="anylang-empty">Для этого уровня книги не найдены.</div>';
      return;
    }
    filtered.forEach(function (book) {
      const card = document.createElement("article");
      card.className = "anylang-card";
      card.innerHTML =
        '<div class="anylang-card-top"><div class="anylang-card-title"></div>' +
        '<div class="anylang-card-actions"><span class="anylang-level"></span><button class="favorite-btn" type="button"></button></div></div>' +
        '<div class="anylang-author"></div><div class="anylang-meta"></div>';
      card.querySelector(".anylang-card-title").textContent = book.title;
      card.querySelector(".anylang-level").textContent = book.level || "?";
      const favorite = card.querySelector(".favorite-btn");
      favorite.textContent = isFavorite(book) ? "♥" : "♡";
      favorite.classList.toggle("active", isFavorite(book));
      favorite.title = isFavorite(book) ? "Убрать из избранного" : "Добавить в избранное";
      card.querySelector(".anylang-author").textContent = book.author;
      card.querySelector(".anylang-meta").textContent = book.count ? book.count + " страниц" : "Испанский текст";
      favorite.addEventListener("click", function (event) {
        event.stopPropagation();
        toggleFavorite(book);
      });
      card.addEventListener("click", function () { openBook(book); });
      list.appendChild(card);
    });
  }

  function parseCatalog(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const result = [];
    const links = doc.querySelectorAll('a[href*="/read"]');
    links.forEach(function (link) {
      const href = link.getAttribute("href") || "";
      if (!/\/(?:books|book-summaries)\/es\/[^/]+\/read$/.test(href)) return;
      const card = link.closest(".views-book-container") ||
        link.closest(".views-column, .views-row, article, .book, .item") || link.parentElement;
      const titleNode = card && card.querySelector(".views-overlay-title, .views-field-title-field");
      const authorNode = card && card.querySelector(".views-overlay-author, .views-field-field-book-author-1");
      const levelNode = card && card.querySelector(".views-overlay-difficulty");
      const pagesNode = card && card.querySelector(".views-overlay-pages-number");
      const text = escapeText(card ? card.textContent : "");
      const title = escapeText(titleNode ? titleNode.textContent : "") ||
        escapeText(link.textContent).replace(/^читать$/i, "") || "Текст AnyLang";
      const author = escapeText(authorNode ? authorNode.textContent : "");
      const match = escapeText(levelNode ? levelNode.textContent : text).match(/\b(A1|A2|B1|B2|C1|C2)\b/);
      const count = escapeText(pagesNode ? pagesNode.textContent : "").replace(/[^\d]/g, "");
      if (!result.some(function (b) { return b.path === href; })) {
        result.push({ title: title, author: author, level: match ? match[1] : "?", path: href, count: count });
      }
    });
    return result;
  }

  function proxyUrl(pathname) {
    return "/api/anylang?path=" + encodeURIComponent(pathname);
  }

  async function fetchAnyLang(pathname) {
    const native = window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" &&
      window.Capacitor.isNativePlatform();
    const urls = native
      ? ["https://anylang.net" + pathname]
      : [
          proxyUrl(pathname),
          "https://api.allorigins.win/raw?url=" + encodeURIComponent("https://anylang.net" + pathname)
        ];
    let lastError;
    const requestOptions = {
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        "Referer": "https://anylang.net/ru/books/es",
        "User-Agent": "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36"
      }
    };
    for (const url of urls) {
      try {
        const response = await fetch(url, requestOptions);
        if (response.ok) return response;
        lastError = new Error("HTTP " + response.status);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("AnyLang недоступен");
  }

  async function refresh() {
    status.textContent = "Обновляю каталог AnyLang…";
    try {
      const paths = ["/ru/books/es"];
      // AnyLang puts the rest of the catalogue on numbered pages.
      for (let page = 1; page <= 8; page++) {
        paths.push("/ru/books?page=" + page + "&field_book_language_value_i18n=es");
      }
      const responses = await Promise.all(paths.map(function (path) {
        return fetchAnyLang(path).then(function (response) { return response.text(); }).catch(function () { return ""; });
      }));
      const parsed = [];
      responses.forEach(function (html) {
        parseCatalog(html).forEach(function (book) {
          if (!parsed.some(function (item) { return item.path === book.path; })) parsed.push(book);
        });
      });
      if (parsed.length) {
        books = parsed;
        status.textContent = "Каталог AnyLang · " + parsed.length + " произведений";
      } else {
        status.textContent = "Показан сохранённый список AnyLang";
      }
    } catch (error) {
      status.textContent = "Показан сохранённый каталог · проверьте интернет";
    }
    render();
  }

  function parseBook(html, book) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const root = doc.querySelector(".container_wrapper .container") ||
      doc.querySelector(".container_wrapper") || doc.querySelector("main");
    if (!root) throw new Error("Текст книги не найден");
    const paragraphs = [];
    root.querySelectorAll(".page").forEach(function (page) {
      page.querySelectorAll("h1,h2,h3,h4,h5,h6,p").forEach(function (node) {
        const text = escapeText(node.textContent);
        if (text && text.length > 1) paragraphs.push({ t: text, h: /^h[1-6]$/i.test(node.tagName) });
      });
    });
    if (!paragraphs.length) {
      root.querySelectorAll("h1,h2,h3,h4,h5,h6,p").forEach(function (node) {
        const text = escapeText(node.textContent);
        if (text && text.length > 1) paragraphs.push({ t: text, h: /^h[1-6]$/i.test(node.tagName) });
      });
    }
    if (!paragraphs.length) throw new Error("В книге не найден испанский текст");
    return { title: book.title, author: book.author, kind: "anylang", paragraphs: paragraphs };
  }

  async function openBook(book) {
    if (!window.ChitalkaAPI || !window.ChitalkaAPI.addRemoteBook) {
      status.textContent = "Приложение ещё загружается";
      return;
    }
    status.textContent = "Загружаю «" + book.title + "»…";
    try {
      const response = await fetchAnyLang(book.path);
      const parsed = parseBook(await response.text(), book);
      await window.ChitalkaAPI.addRemoteBook(parsed);
    } catch (error) {
      status.textContent = "Не удалось загрузить текст. Проверьте интернет.";
      if (window.ChitalkaAPI.toast) window.ChitalkaAPI.toast("AnyLang: " + error.message);
    }
  }

  document.querySelectorAll(".level-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      level = button.dataset.level;
      document.querySelectorAll(".level-btn").forEach(function (b) {
        b.classList.toggle("selected", b === button);
      });
      render();
    });
  });
  document.getElementById("refreshAnyLang").addEventListener("click", refresh);
  render();
  refresh();
})();
