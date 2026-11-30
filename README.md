# Эрудит

Онлайн-игра в слова для двоих: создаёшь игру, отправляешь другу короткую ссылку, играете в реальном времени. Без регистрации.

- Режимы «Обычный» (за ход можно ставить фишки в разные места, слова вплотную; все касания по горизонтали и вертикали должны быть словами) и «Кроссворд» (одно слово в одну линию, которое пересекает или продолжает уже выложенные).
- Таймер на ход от 10 секунд до 10 минут или без таймера.
- Начальное слово из 6–7 букв, бонусные клетки, джокеры и бонус за все 7 фишек включаются и выключаются.
- Слова, которых нет в словаре, можно вынести на голосование соперника и при желании добавить в словарь.

## Стек

Node.js 26 (TypeScript запускается напрямую, без сборки), Fastify, SSE, Prisma + SQLite, шаблоны на tagged template literals (общие для сервера и браузера), тонкий клиент на TypeScript, собранный esbuild.

```
src/
  api/        HTTP-ручки, маршрут = путь файла (src/api/games/move.ts → POST /api/games/move)
  pages/      HTML-страницы (SSR)
  views/      шаблоны, общие для сервера и клиента
  game/       чистый движок игры без IO (правила, подсчёт, мешок), общий с клиентом
  services/   партии в памяти + SQLite, таймеры, SSE; словарь
  container/  конфиг, логгер, БД, сервер
  types/      типы, разложены по тем же папкам
client/       браузерный клиент (drag-and-drop на Pointer Events, SSE)
scripts/      сборка клиента, словарь, деплой
tests/        game/ — юнит-тесты движка (node:test), e2e/ — Playwright, два игрока
```

## Разработка

```sh
npm ci
cp .env.example .env
npx prisma migrate dev          # создаёт data/erudit.db
npm run dict:import             # скачивает источники, собирает и загружает словарь
npm run dev:client              # пересборка клиента при изменениях
npm run dev                     # сервер на http://127.0.0.1:3000
npm test                        # юнит-тесты
npm run test:e2e                # e2e (первый раз: npx playwright install chromium)
npm run lint                    # eslint + tsc + prettier
```

## Продакшен

Docker Compose, приложение слушает только `127.0.0.1:3000`, снаружи — обратный прокси с TLS.

```sh
cp .env.example .env            # NODE_ENV=production, COOKIE_SECRET и ADMIN_TOKEN: openssl rand -hex 32
docker compose up -d --build
# словарь: положите собранный data/words.tsv в ./data — при пустом словаре он загрузится на старте
scripts/deploy.sh               # дальнейшие обновления: pull, build, restart, очистка старых образов
```

Добавить слова в словарь: `POST /api/admin/words` с заголовком `Authorization: Bearer <ADMIN_TOKEN>` и телом `{"words": ["слово"]}`.

## Словарь

Собирается скриптом `scripts/dictionary/build.ts` из открытых источников и в репозиторий не входит:

- [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) — MIT;
- Викисловарь через [kaikki.org](https://kaikki.org) — CC BY-SA 4.0 / GFDL;
- [OpenRussian](https://github.com/Badestrand/russian-dictionary) (только частотность) — CC BY-SA 4.0.
