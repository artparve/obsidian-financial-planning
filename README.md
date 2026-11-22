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

Пока плагин не добавляет команд, элементов интерфейса и не изменяет заметки.

## Релизы

`npm version patch`, `npm version minor` или `npm version major` синхронизируют
версию в `package.json`, `manifest.json` и `versions.json` и создают Git-тег.
После отправки тега GitHub Actions собирает плагин и создаёт черновик релиза.

## Документация Obsidian

- [Создание плагина](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin)
- [Справочник API](https://docs.obsidian.md/Reference/TypeScript+API)
