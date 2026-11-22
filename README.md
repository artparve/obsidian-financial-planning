# Financial planning

Плагин Obsidian для ведения личного бюджета в Markdown-заметках.
Сейчас в репозитории минимальный каркас: учёт операций и интерфейс бюджета ещё не реализованы.

## Разработка

Используйте Node.js 22 или 24 и npm.

```bash
npm ci
npm run dev
```

`npm run dev` пересобирает `main.js` при изменении исходников в `src/`.

## Проверки

```bash
npm run build
npm run lint
```

Сборка проверяет типы TypeScript и создаёт `main.js` в корне проекта.
Зависимости и результат сборки не входят в Git.

## Проверка в Obsidian

Для разработки используйте отдельное тестовое хранилище.
Скопируйте `main.js` и `manifest.json` в `.obsidian/plugins/financial-planning/`
внутри этого хранилища и включите **Financial planning** в настройках сторонних плагинов.
Если появится `styles.css`, копируйте его вместе с ними.

Для автоматической сборки и копирования в тестовое хранилище запустите:

```bash
npm run dev:test
```

Хранилище должно находиться рядом с репозиторием, в папке
`obsidian-financial-planning-test`, и быть хотя бы раз открыто в Obsidian.
После каждой успешной сборки команда копирует `main.js`, `manifest.json` и
`styles.css` (если он есть) в `.obsidian/plugins/financial-planning/` этого хранилища.
Изменения манифеста и CSS также отслеживаются. Удалённый из проекта CSS удаляется
и из папки установленного плагина. Остановка — `Ctrl+C`.

После обновления файлов выключите и включите плагин в Obsidian;
при изменении `manifest.json` перезапустите приложение.
Как и `npm run dev`, эта команда не проверяет типы: для этого используйте `npm run build`.

Пока плагин не добавляет команд, элементов интерфейса и не изменяет заметки.

## Релизы

`npm version patch`, `npm version minor` или `npm version major` синхронизируют
версию в `package.json`, `manifest.json` и `versions.json` и создают Git-тег.
После отправки тега GitHub Actions собирает плагин и создаёт черновик релиза.

## Документация Obsidian

- [Создание плагина](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin)
- [Справочник API](https://docs.obsidian.md/Reference/TypeScript+API)
