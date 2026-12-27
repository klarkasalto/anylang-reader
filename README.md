# AnyLang Reader

Читалка адаптированных книг с [AnyLang](https://anylang.net): испанские тексты по уровням A1–C2, собственный словарь и озвучка. Веб-версия работает в браузере, Android-версия собирается через Capacitor.

## Возможности

- **Библиотека:** импорт книг в `.txt` и `.epub`, встроенный пример (дон Кихот), сохранение прогресса чтения.
- **Каталог AnyLang:** тексты с anylang.net по уровням A1–C2, фильтр по уровню, избранные книги, обновление каталога.
- **Чтение:** размер шрифта, интерлиньяж и тема (светлая, сепия, тёмная); прогресс-бар по книге.
- **Работа со словом:** нажатие на слово открывает карточку с частью речи, переводом, предложением-контекстом и переводом фразы; озвучка (Web Speech), копирование, добавление в «Мой словарь».
- **Офлайн-словарь:** встроенная база переводов (`www/dictionary.js`).
- **Хранение:** книги и позиции чтения — в IndexedDB, избранное, словарь и настройки — в `localStorage`.

## Запуск веб-версии

Нужен Node.js 18+.

```powershell
npm ci
npm start
```

Откройте http://localhost:4177. Сервер (`server.js`) раздаёт `www/` и проксирует каталог AnyLang через `/api/anylang?path=...` (обход CORS). Порт можно изменить переменной `PORT`.

## Сборка Android APK

Нужны Node.js, JDK 21 и Android SDK. Скрипт ищет инструменты в `../.tools` и `%LOCALAPPDATA%\Android\Sdk`, выполняет `npx cap sync android` и `gradlew :app:assembleDebug`, результат — `AnyLangReader.apk`.

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

## Структура

```text
AnyLangReader/
├─ www/
│  ├─ index.html        экраны библиотеки, читалки, настроек и словаря
│  ├─ styles.css        дизайн-система, светлая/сепия/тёмная темы
│  ├─ app.js            библиотека, чтение, карточка слова, словарь, настройки
│  ├─ anylang.js        каталог AnyLang: загрузка, парсинг, уровни, избранное
│  ├─ dictionary.js     офлайн-словарь
│  └─ epub.js           разбор EPUB
├─ samples/             сохранённые страницы anylang.net для отладки парсера
├─ server.js            локальный сервер + прокси /api/anylang
├─ android/             нативный проект Capacitor
├─ build.ps1            сборка debug APK → AnyLangReader.apk
├─ capacitor.config.json
└─ package.json
```

## Технологии

Vanilla JS + CSS, Capacitor 8, Android WebView, Node.js (локальный сервер). Внешний контент — anylang.net (живой каталог и тексты); без сети доступны импортированные книги и офлайн-словарь.

## Лицензия

MIT — см. [LICENSE](LICENSE).
