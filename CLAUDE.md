# CLAUDE.md

Инструкции для работы с этим репозиторием (Dibird — React Native / Expo приложение).

## Правила поведения

- Отвечай всегда на русском языке — независимо от языка вопроса, кода или комментариев.
- **Комментарии в коде — только на английском.** Это касается всех видов: `//`, блочных `/* */`, JSDoc `/** */` и JSX `{/* */}`. Правило про ответы на русском на код не распространяется: пишешь новый комментарий или правишь существующий — по-английски. Русский в коде допустим только внутри строк-данных (фикстуры тестов, значения `locales/ru.json`, ru-строки системных запросов в `LOCALES` в `app.config.js`) и как процитированный пример локализованного текста внутри английского комментария (см. `util/sortOptionsList.ts`, `types.ts`).
- Меняй только то, что нужно для задачи; не рефактори попутно и не трогай несвязанные файлы. Но если по пути замечаешь баг, потенциальную проблему или уместный рефакторинг — сообщи об этом отдельным пунктом в конце ответа, не правя молча. Не глуши находку молчанием и не исправляй без спроса (кроме случаев, когда без фикса задача не работает).
- При неоднозначных требованиях — задай уточняющий вопрос, не додумывай. Честно говори, когда не уверен.
- Переиспользуй существующие утилиты и паттерны вместо новых сущностей — ищи перед тем, как писать.
- Не считай работу законченной, пока `npm run check` и `npm test` не зелёные — показывай вывод.
- Сохраняй стиль «почему»-комментариев: неочевидные edge-cases (react-query/offline, регрессии) документируй комментарием — на английском (см. выше).

## Git

- **Коммиты я делаю сам.** Не запускай `git commit`, `git push` и т.п. даже после согласованной реализации — только вношу изменения в файлы.

## Задачи: бэклог в Notion, планы в md

- **Бэклог фронта и бэка — база DiBird в Notion**: https://app.notion.com/p/32155019342380cfad5fd6ac2e6e03e2 (data source `collection://32155019-3423-80f6-8d02-000b3c9d9d0e`). Доступ — MCP-коннектор `notion-apple`. Коннектор `notion` — другой воркспейс (поиск работы и лиды, там DiBird — только направление), задачи приложения туда не заводить.
- **Статусы**: `Bugs` — баги; `Ver Next` — следующий релиз; `Backlog` — решено делать, но не сейчас; `Icebox` — отложено без срока; `In progress`; `To Release` — сделано, ждёт выкатки; `Closed` — выкачено, склеено или отменено. Поле `type`: `Bug`, `Blocked` (ждёт внешнего, причина — в карточке).
- **Кто за что отвечает.** Notion отвечает на вопрос «что и когда» (статус, приоритет, платформа), md-планы в `docs/` (`*_PLAN.md`, `*_STATUS.md`, `RELEASE_CHECKLIST.md`, `STORE_RELEASE_STEPS.md`) — на «как и почему» (контекст, дизайн, решения, журнал). Статус задачи хранится только в Notion; в md у закрытого пункта ставится лишь «СДЕЛАНО (дата)».
- **Связь двусторонняя.** Каждый открытый пункт в md, который собираемся делать, помечен `→ [Notion #NNN](url)`; карточка в конце пишет «Источник: `ФАЙЛ.md` §…». Открытый пункт без маркера — либо явно помечен в md как «не делаем / решение пользователя», либо это рассинхрон.
- **Правила синхронизации:**
  1. Перед началом задачи прочитай карточку и md из её «Источника».
  2. Задача сделана — в md отметь «СДЕЛАНО (дата)», карточку переведи в `To Release` (`Closed` ставлю я после релиза). Работа в процессе — статус `In progress`, прогресс пиши в md.
  3. Нашёл по пути новый открытый пункт и записываешь его в md — в ответе предложи карточку (название, статус, место в приоритете). После моего «да» заведи её и поставь маркер; без согласия в Notion ничего не создавай.
  4. Детали реализации пиши в md, а не в карточку; в карточке — суть и ссылка на источник.
  5. Карточку закрыли, склеили или перенесли — обнови маркер в md.
- **Проверка рассинхрона** (обязательна при правке md-планов и при разборе бэклога): `grep -rn --include='*.md' "Notion #" . /Users/esculapweb/Py/dibird/docs /Users/esculapweb/Py/dibird/docker` — все маркеры, их статусы сверить одним SQL-запросом к data source по `"userDefined:ID"`; `grep -rn --include='*.md' -e '- \[ \]' . /Users/esculapweb/Py/dibird/docs /Users/esculapweb/Py/dibird/docker | grep -v "Notion #" | grep -v RELEASE_CHECKLIST.md` — открытые чекбоксы без маркера. Чекбоксы `RELEASE_CHECKLIST.md` — ручной чек-лист на каждый релиз, а не задачи, маркеры им не нужны. Бэкендовые планы лежат в `/Users/esculapweb/Py/dibird/docs/` и размечаются так же; инфраструктурные (переезды VPS, storage) — в README наборов скриптов в `/Users/esculapweb/Py/dibird/docker/`.

## Команды

- `npm run check` — typecheck (`tsc --noEmit`) + eslint. Прогоняй перед тем, как считать работу законченной.
- `npm run typecheck` — только проверка типов.
- `npm run lint` — только eslint.
- `npm test` — jest. `npm run test:watch` для разработки, `npm run test:coverage` — с покрытием.
- `npm run e2e` — Maestro e2e (`.maestro/run.sh`), `npm run e2e:ios` / `e2e:android`, `npm run e2e:parallel` — обе платформы одновременно (`.maestro/run-parallel.sh`, логи в `.maestro/.logs/`). Один флоу — аргументом: `npm run e2e:ios -- .maestro/login.yaml`. Аккаунт свой на каждую платформу (`IOS_EMAIL`/`ANDROID_EMAIL` в `.maestro/.env.local`) — именно это и позволяет гонять параллельно. Платформа флоу задаётся тегами в его шапке; состав и платформенные ограничения — в `docs/RELEASE_CHECKLIST.md` §1.
- `npm run e2e:ids` — список всех `testID` из `screens/`/`components/`. `npm run e2e:lint` — сверяет `id:`-селекторы всех флоу с этим списком и проверяет синтаксис (`maestro check-syntax`). Устройство не нужно, работает за секунду.
- `npm run e2e:scratch -- <файл>` — прогон одноразового флоу из `.maestro/scratch/` (в `.gitignore`, в батч не попадает).
- `npm start` — Expo dev server. `npm run ios` / `npm run android` — нативная сборка.
- `npm run i18n:extract` — извлечение строк локализации. `npm run i18n:empty` — ищет пустые значения в `locales/*.json` (прогоняй после extract), `npm run i18n:unused` — печатает неиспользуемые ключи (см. «Правила кода»).
- `npm run update:production` / `update:preview` / `update:development` — публикация OTA-апдейта через EAS в соответствующий канал (внешнее действие, уходит пользователям).
- `npm run speech-lab` — прогон записей через распознаватель речи Apple на этом Mac (тот же движок и языковая модель, что у диктовки на iOS): подсказки и вес модели пробуются за минуты, без нативной сборки (`scripts/speech-lab/README.md`).

## Работа с e2e (Maestro)

- **Перед любой правкой или разбором флоу прочитай `docs/RELEASE_CHECKLIST.md` §1** — там состав флоу, поведение эмулятора (авиарежим, wifi, залипание HTTP-стека), практика прогонов и инструменты отладки. Известные блокеры и тупики уже описаны там; §3 — что именно проверяет каждый офлайн-флоу, §6 — очередь следующих. И загляни в `git status`: незакоммиченный `.md` в корне или в `docs/` — почти всегда рабочая записка незавершённого захода, читать её до начала работы.
- **Селекторы не выдумывай — снимай с устройства.** `.maestro/ui.sh` печатает иерархию живого экрана, отфильтрованную до `testID` и текстов; `npm run e2e:ids` — что вообще есть в коде. Скриншот показывает, что нарисовано, но не то, каким селектором до этого дотянуться, — а цена ошибки в селекторе это полный прогон (~90 с).
- **Итерируй на скретч-флоу, а не на боевом.** Флоу без `launchApp` стартует из текущего состояния приложения, и проверка одного шага стоит секунды вместо полутора бутстрапов.
- **Разбор падения начинай с логов приложения.** При падении Android-прогона `run.sh` кладёт `.maestro/.logs/<flow>.logcat` — там строки самого приложения (`[AUTH API ERROR]` и прочее), то есть причина, а не симптом. Если был нативный краш — рядом `<flow>.crash.logcat` с сигналом, abort message и стеком (в основной лог они не попадают). Дальше — артефакты Maestro в `~/.maestro/tests/<timestamp>/`.
- **Не расследуй странность автотеста без спроса.** Если фича работает (видно на экране, юнит-тесты зелёные), а флоу спотыкается на постороннем шаге — максимум два повтора, затем остановись: скажи, что готово, что странно и сколько займёт разбор, и спроси, нужен ли он. Так на #522 (25.12.2026) большая часть времени ушла на пропавший тап, к фиче не относившийся.
- **Wifi на эмуляторе не включать.** Явно включённый wifi переживает авиарежим, и офлайн-флоу молча начинают тестировать пустоту — зелёные там, где должны быть красные. Изоляция сети делается только авиарежимом поверх мобильных данных.

## Стек

Полный список зависимостей — в `package.json`; ниже только ключевые архитектурные выборы. Для задачи бери библиотеку из этого списка, не добавляй конкурирующую (напр. не тащить redux/zustand поверх react-query, formik, moment, другой HTTP-клиент вместо axios).

- **Платформа**: Expo ~57 (React Native 0.86, React 19.2), режим prebuild / CNG, `expo-dev-client`; OTA-обновления через `expo-updates` + EAS. Язык — TypeScript (strict). Локальные нативные модули — в `modules/` (`speech-language-model`, только iOS); патчи зависимостей — `patch-package` (`patches/`, применяются в `postinstall`).
- **Папки `android`/`ios` НЕ закоммичены** (обе в `.gitignore`) — они генерируются `expo prebuild` из `app.config.js` при сборке. Правки нативной конфигурации (permissions, intent-filters, entitlements, Info.plist) вноси только в `app.config.js` или в config-плагин в `plugins/`: изменения прямо в `android/`/`ios/` никуда не доедут и будут затёрты следующим prebuild.
- **Навигация**: React Navigation — `native-stack` + `drawer`.
- **Серверные данные**: TanStack React Query; кэш персистится в AsyncStorage (`query-persist-client-core` + `query-async-storage-persister`). HTTP — `axios`.
- **Локальная БД / оффлайн**: Drizzle ORM поверх `expo-sqlite` (рантайм); `drizzle-kit` — миграции (`drizzle/`); `better-sqlite3` — только в тестах. Состояние сети — `@react-native-community/netinfo` (`services/sync/networkStatus.ts`).
- **Хранилища (не путать)**: AsyncStorage — кэш react-query и простые KV; `expo-secure-store` — секреты/токены; `expo-sqlite`/Drizzle — оффлайн-зеркало данных.
- **i18n**: `i18next` + `react-i18next`.
- **Аутентификация**: Google (`@react-native-google-signin`), Apple (`expo-apple-authentication`), биометрия — `expo-local-authentication`.
- **UI**: `react-native-reanimated` (+ `react-native-worklets`), `react-native-gesture-handler`, `@gorhom/bottom-sheet`, `react-native-safe-area-context`, `react-native-screens`, `react-native-svg`, `expo-image`, `react-native-render-html`. Тосты — `react-native-toast-message` (через него работает `showErrorToast`).
- **Карты**: MapLibre (`@maplibre/maplibre-react-native`).
- **Медиа/файлы/гео**: `expo-audio`, `expo-image-picker` / `expo-image-manipulator`, `expo-file-system`, `expo-sharing`, `expo-location`.
- **Голосовой ввод**: `expo-speech-recognition` (с патчем в `patches/`) + `modules/speech-language-model`; хук — `hooks/useSpeechInput.ts`, контекст — `docs/VOICE_INPUT_PLAN.md`.
- **Пуши**: `expo-notifications`.
- **Мониторинг/аналитика**: Sentry (`@sentry/react-native`), Firebase Analytics (`@react-native-firebase/analytics`), EAS Observe (`expo-observe`, метрики запуска/TTI — `docs/OBSERVE_PLAN.md`).

## Правила кода

- **TypeScript strict** включён (`tsconfig.json`) — не ослаблять, без неявного `any`.
- **ESLint**: `no-unused-vars` = error; для намеренно неиспользуемого — префикс `_` (`_arg`). Не глушить правила через `// eslint-disable` без причины.
- **Нет `exhaustive-deps`**: массивы зависимостей `useEffect`/`useMemo` курируются вручную (напр. `hooks/useItem.ts` намеренно опускает `showErrorToast`) — не «чинить» deps вслепую.
- **i18n**: все пользовательские строки только через i18next (`useTranslation` / `i18n.t`), включая тексты ошибок — без хардкода. Ключи flat snake_case в `locales/en.json` + `locales/ru.json` (держать в паре). После добавления строк — `npm run i18n:extract`.
- **Динамические ключи i18n**: `i18next-parser` видит только литеральные `t("...")`, поэтому ключ, собираемый в рантайме (`t(RANK_TITLE_KEY[rank])`, `t(occurrence.key)`, `t(group.labelKey)`, ключ из ответа бэка), для экстрактора не существует. Удалить его он больше не может (см. ниже), но и `npm run i18n:unused` покажет такой ключ мёртвым. Заводя его, перечисли **все** варианты комментарием в самом низу файла, где он резолвится (парсер вычитывает `t()` и из комментариев): блок `// t("country_status_endemic")` по строке на вариант — см. `util/taxonomy.ts`, `components/Taxonomy/taxonTraitConfig.ts`, `components/Main/BirdOfTheDay.tsx`.
- **`npm run i18n:extract` только добавляет ключи и идемпотентен.** Так настроено намеренно (`keepRemoved` + `createOldCatalogs: false`, разбор причин — в шапке `i18next-parser.config.js`): раньше команда молча удаляла динамические ключи, воскрешала мёртвые из `locales/*_old.json` и затирала живой перевод пустой строкой оттуда же. Архивных `*_old.json` в репозитории больше нет, заводить их обратно нельзя. Обратная сторона: неиспользуемые ключи теперь копятся — найти их можно `npm run i18n:unused` (только печатает, ничего не удаляет), удалять руками и осознанно.
- **Пустых значений (`"key": ""`) в `en.json`/`ru.json` быть не должно**: пустая строка — валидный перевод, она победит фолбэк, и в UI будет пусто.
- **Плюрализация**: ключ, который вызывается с `count`, задавай сразу всеми формами CLDR — `_one`/`_other` для en и `_one`/`_few`/`_many`/`_other` для ru (`compatibilityJSON: "v4"`), без базового ключа. Базовый ключ работает только через фолбэк, а экстрактор всё равно допишет рядом пустые формы. См. `species_catalog_count` в `locales/ru.json`.
- **React Query**: включай `language` в query-key, когда сервер локализует ответ, иначе при `staleTime` = сутки отдаётся устаревшая языковая версия. См. `hooks/useItem.ts`, `hooks/Diary/useOfflineDiary.ts`.
- **Безопасный доступ к `data` ответа**: не обращайся к вложенным полям одиночным `?.` — `data?.a.b` всё равно падает, если `a` пусто. Ответ бывает частичным (напр. `{ redirect }` при межъязыковой ссылке на таксон — без `multilangs`/`countries`/`parents`) или устаревшим из offline-кэша, а `useMemo`/`useEffect` выполняются до ранних `return` по `!data`/`data.redirect`. Прокидывай `?.` до конца цепочки (`data?.a?.b`) и давай фолбэк (`?? {}` / `?? []`). Полагаться на вложенные поля без `?.` можно только после ранних `return`.
- **Ошибки**: не вызывать `Sentry.captureException` вручную и не глушить пустым `catch`. Ошибки идут через `services/errors.ts` (`normalizeApiError`) и тост `showErrorToast` (`hooks/useApiError.ts`). Мутации — через `useMutationWithTranslation` (авто-тост, кроме 400-валидации).
- **Offline-first сущности** (Diary/Observation/Place): репозиторий в `hooks/repositories/` + зеркало в Drizzle. Паттерны: negative temp id (`nextTempId()`), `client_request_id` для идемпотентности, `db.transaction` для мульти-записи, overlay для склейки локальных изменений. Не изобретать заново.
- **Тесты**: colocated `__tests__/`, файлы `.test.tsx`; `jest-expo` + `@testing-library/react-native`. Для hook-тестов React Query — реальный `QueryClient` (retry off), а не мок react-query. Репозитории — тестовая БД через `hooks/repositories/testDb.ts` (`services/db/client` глобально замокан в `jest.setup.js`).

## Бэкенд

- Django-бэкенд лежит в отдельном репозитории: `/Users/esculapweb/Py/dibird`.
- **Перед любыми правками бэкенда прочитай `/Users/esculapweb/Py/dibird/CLAUDE.md`** — там стек, команды и конвенции бэка (в эти сессии он не подгружается автоматически, т.к. репозиторий вне рабочей папки).
- manage.py-команды запускаются через docker: `docker compose exec web ...` из `docker/dibird_local` (не host python).
