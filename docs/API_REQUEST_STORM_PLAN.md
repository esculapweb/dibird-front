# Шторм запросов после мутаций: 429 и 404 на удалённых сущностях

Разбор от 23.12.2026 по Sentry (issues REACT-NATIVE-B, REACT-NATIVE-T).
Исправления §1 и §2 сделаны 23.12.2026 (#511, #512), на устройстве не
проверялись — только jest; проверка после выкатки — в конце файла.

## Context

18.12.2026 07:35–07:46 UTC у одного пользователя (iOS, store 26.08.0 + OTA)
Sentry получил ~600 событий: ~280 предупреждений `API … → 429` по всем
экранам (`checklist2`, `stat2`, `dashboard-stats2`, `observation2/activity`,
`bird-of-day2`, даже `POST observation2`), 221 `Cache fallback masked 429` и
84 `GET /myapi/observation2/812992/ → 404`. 22.12 — похожая, но слабая картина
на `diary2/14310/` (404 ×7).

По breadcrumbs первых событий видно, что это не одна причина, а две, и обе
сидят в инвалидации после мутаций.

Лимит бэкенда: `REST_FRAMEWORK['DEFAULT_THROTTLE_RATES']['user'] = '120/min'`
(`dibird/app/dibird/settings.py`).

## 1. Удалённая сущность остаётся в кэше react-query → [Notion #511](https://app.notion.com/p/43f55019342381aabf3fca3f110164a1)

Последовательность из breadcrumbs события `d69c6bb5…`:

```
07:38:50  GET    /observation2/812992/  200   ← открыл ObservationDetail
07:38:53  DELETE /observation2/812992/  204   ← удалил
07:38:53  GET    /observation2/812992/  404   ← через 60 мс
```

- `useDeleteObservation` (`hooks/Observation/useOfflineObservation.ts`) после
  успешного DELETE вызывает `observationRepository.removeLocal(id)`, но запрос
  `["Observation", id, language]` из кэша react-query не убирает —
  `removeQueries` в проекте не вызывается нигде.
- `onSettled` → `invalidateObservationCaches` инвалидирует префикс
  `["Observation"]` с `refetchType: "all"`, то есть перезапрашивает и
  несмонтированные детальные запросы — включая только что удалённый.
- Ошибка не стирает `data` запроса, `gcTime` — сутки, так что запрос живёт и
  перезапрашивается после **каждой** следующей мутации наблюдения. Плюс один
  повтор от `retry` (`services/queryClient.ts` повторяет любой не-5xx один раз).
  18.12 это дало 122 запроса за 8 минут (84 × 404, остальные 38 уже упёрлись в
  429).
- `useDeleteObservation` не прогоняет 404 через `assertNotGone`, но это здесь
  ни при чём: локальной копии уже нет, `cachedRead` пробрасывает ошибку.

Тот же рисунок, по коду, у дневника (`useDeleteDiary` в
`hooks/Diary/useOfflineDiary.ts` → `invalidateDiaryCaches`, `refetchType:
"all"`) и места (`hooks/Place/useOfflinePlace.ts`). Для дневника breadcrumbs
22.12 не проверены — только число 404 на `diary2/14310/`.

Что делать:

- [x] → [Notion #511](https://app.notion.com/p/43f55019342381aabf3fca3f110164a1) **СДЕЛАНО (23.12.2026)** Убирать запрос удалённой
  сущности из кэша после успешного DELETE — онлайн-путь в `useDelete*` и ветка
  DELETE в `services/sync/observationSync.ts` / `diarySync.ts` / `placeSync.ts`.
  Голый `removeQueries` не годится: `onSettled` хука срабатывает раньше
  `goBack()` экрана, экран деталей ещё смонтирован, и observer на следующем
  рендере пересоздаёт удалённый запрос, перезапрашивает его (404) и держит
  новый в кэше ещё сутки. Сделано через `services/deletedEntities.ts`:
  `forgetDeletedEntity` запоминает id на сессию и удаляет запросы по префиксу
  `[kind, id]` (все языки, у Place и все params) — сразу, если наблюдателей
  нет, иначе по уходу последнего; `queryFn` детальных хуков
  (`useObservationItem` / `useDiaryItem` / `usePlaceItem`) для такого id в сеть
  не ходит и отдаёт уже показанные данные. Это закрывает все инвалидации в
  проекте (их 25) без правки каждой. Temp id игнорируются: на сервере их нет.
- [x] → [Notion #511](https://app.notion.com/p/43f55019342381aabf3fca3f110164a1) **СДЕЛАНО (23.12.2026)** Не повторять 404 (и 410 —
  та же семантика, что в `assertNotGone`) в `retry` (`services/queryClient.ts`):
  сущности нет, второй запрос ничего не изменит. Тест —
  `services/__tests__/queryClient.test.ts`.
- [x] → [Notion #511](https://app.notion.com/p/43f55019342381aabf3fca3f110164a1) **СДЕЛАНО (23.12.2026)** Тесты:
  `services/__tests__/deletedEntities.test.ts`; регрессия в
  `useOfflineObservation.test.tsx` («never refetches a server-deleted
  observation…» — без фикса ловит 2 GET после удаления, как в инциденте);
  вызов `forgetDeletedEntity` в delete-кейсах трёх sync-тестов.

## 2. Онлайн-мутация перезапрашивает 11 запросов, без батчинга → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c)

Breadcrumbs первого 429 (`b0ad3744…`): пользователь на экране чеклиста
добавлял виды по одному (Checklist → ObservationEditor → сохранить → назад)
каждые 3–4 секунды — обычный сценарий, не злоупотребление.

- После каждого `POST /observation2/` `onSettled` → `invalidateObservationCaches`
  перезапрашивает весь `INVALIDATION_MAP.Observation.update` с `refetchType:
  "all"`. В breadcrumbs на одно сохранение 11 GET: `observation2/activity` ×2,
  `checklist2` ×3, `stat2` ×3, `dashboard-stats2` ×2, `bird-of-day2` ×1 — плюс
  каждый `["Observation", id]`, открытый за последние сутки (разбор по
  запросам — ниже).
- 11 запросов × 15–20 сохранений в минуту = 165–220 запросов/мин при лимите
  120/min. Первый 429 — на третьем-четвёртом сохранении подряд.
- Дальше хуже: `retry` повторяет 429 сразу, держа лимит перегретым, а
  `cachedRead` подменяет ответ кэшем — пользователь молча видит устаревшие
  чеклист и статистику и не понимает, что что-то не так.
- Фоновый sync уже решил эту проблему для себя: `invalidateObservationQueries`
  в `services/sync/observationSync.ts` ставит ключи в
  `syncBatch.queueInvalidation`, и каскад инвалидирует каждый ключ один раз.
  Онлайн-путь (`useCreateObservation`, `useUpdateObservation`,
  `useUpdateObservations`, `useDeleteObservation`) этим не пользуется. Diary и
  Place устроены так же.

Сначала рассматривался батчинг через `queueInvalidation` (вариант A) и
`refetchType: "active"` (B). Батчинг отброшен (23.12.2026): внутри одного
сохранения ключи и так уникальны, а сохранения идут раз в 3–4 с — окно меньше
секунды ничего не склеит, а окно ~10 с оставляет чеклист без отметки только что
добавленного вида (overlay у `checklist2` нет), и вид легко добавить второй раз.

### Разбор: что уходит после одного сохранения

Breadcrumbs 18.12, 07:35:18 (в них каждый запрос дважды — `http` и `xhr`;
уникальных GET 11, а не 13). Стек: Main (смонтирован под чеклистом) → чеклист
(`StatScreen`) → только что закрытый редактор.

| # | Запрос | Откуда | Состояние | Нужен сразу |
|---|---|---|---|---|
| 1 | `checklist2` (дерево) | чеклист | на экране | **да** |
| 2 | `checklist2` (плоский), **те же параметры** | вариант в кэше, ключ отличается `queryKeyExtra: "flat"` | не на экране | нет, дубль №1 |
| 3 | `checklist2 seen=true` | вкладка «увиденные» в кэше | не на экране | нет |
| 4 | `stat2 seen=true` | `NewSpecies` на Main | под стеком | при возврате на Main |
| 5 | `stat2 per_page=2500` без даты | `useFilterLabels` ← `FilterChips` в `ListScreen` — **сам чеклист** (подпись чипа «вид») | на экране | нет: чипа «вид» нет |
| 6 | то же с датой | выпадающий список видов в редакторе (закрыт) | не на экране | при открытии редактора |
| 7 | `dashboard-stats2` с датой | дашборд Main | под стеком | при возврате на Main |
| 8 | `dashboard-stats2` без даты | вариант от старых фильтров | не на экране | нет |
| 9 | `activity new=true` без территории | вариант от старых фильтров | не на экране | нет |
| 10 | `activity` с территорией и датой | `Sparkline` / `NewSpecies` на Main | под стеком | при возврате на Main |
| 11 | `bird-of-day2` | Main | под стеком | почти никогда (см. ниже) |

Две причины:

- `refetchType: "all"` перезапрашивает **каждый вариант ключа, побывавший в
  кэше за `gcTime`** — старые фильтры, другие вкладки, другой вид. Таких 5 из
  11 (№2, 3, 6, 8, 9).
- native-stack держит Main смонтированным под чеклистом, и его 4 запроса
  (№4, 7, 10, 11) для react-query активны, хотя их никто не видит.
- `useFilterLabels` грузит весь список видов (до 2500 строк) на любом экране с
  территорией, хотя нужен он только для подписи чипа «вид» (№5). На чеклисте
  он активен и перезапрашивается после каждого сохранения.

Первоначально №5 был ошибочно отнесён к закрытому редактору, и итог решения
был записан как «5 → 1»; на деле после первых двух правок оставалось 2 GET на
сохранение. Найдено при сверке плана с кодом 23.12.2026.

### Решение (23.12.2026)

- Онлайн-мутации наблюдения инвалидируют с `refetchType: "active"` (default)
  — `invalidateObservationCaches` в `hooks/Observation/useOfflineObservation.ts`.
  11 → 6 GET на сохранение. Sync (`services/sync/syncBatch.ts`) оставлен на
  `"all"`: он раз на reconnect и уже батчится.
- Виджеты Main отписываются, пока экран не в фокусе: `util/whileFocused.ts`
  (`subscribed: isFocused` из react-query v5 + `gcTime` сутки, иначе без
  наблюдателя запрос соберётся через 5 минут и Main вернётся скелетонами).
  `useIsFocused` — один раз в `MainScreen`, виджетам (`Sparkline`,
  `BirdOfTheDay`, `NewSpecies`) — пропом `isFocused`; `useActivity` и `useList`
  принимают `focusOptions`. С `focusOptions` у `useList` выключен собственный
  перезапрос на фокус: повторная подписка уже перезапрашивает устаревший
  запрос, а `refetch()` из фокус-эффекта отменил бы его и выстрелил второй раз.
  6 → 2 GET на сохранение из чеклиста; Main обновляется один раз при возврате.
- Список видов в `useFilterLabels` (`hooks/useFilterLabels.ts`) грузится,
  только если есть чип «вид» и для него нет готового имени (`hints.speciesName`);
  значение фильтра передаёт `FilterChips` третьим аргументом. 2 → 1 GET на
  сохранение — только сам чеклист (№1). Цена: если вид выбран без подсказки
  имени, чип пару сотен миллисекунд показывает «...», пока грузится список —
  раньше он был загружен заранее.
- Цена: экран, открытый позже (список наблюдений, Main), первым кадром
  показывает данные до сохранения и сразу обновляется — раньше его
  перезапрашивали заранее.

Что делать:

- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (23.12.2026)** `refetchType: "active"` для онлайн-мутаций
  Observation и отписка виджетов Main вне фокуса — см. «Решение».
- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (23.12.2026)** Не повторять 429 в `retry`
  (`services/queryClient.ts`, вместе с 404 из §1). `Retry-After` не учитывается:
  react-query перезапросит при следующей инвалидации или открытии экрана, а
  отложенный повтор при серии мутаций всё равно попал бы в тот же шторм —
  лечится сокращением перезапросов (пункт выше).
- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (23.12.2026)** Тесты: в
  `useOfflineObservation.test.tsx` — три сохранения подряд перезапрашивают
  только смонтированный запрос, закэшированный вариант лишь помечен stale;
  `useList.test.tsx` — `focusOptions` (без подписки инвалидация не
  перезапрашивает, повторная подписка — ровно один запрос, свежие данные — ни
  одного); `NewSpecies.test.tsx` — фокус доходит до обоих запросов виджета.
- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (23.12.2026)** `useFilterLabels` не грузит
  список видов без чипа «вид» или при известном имени — см. «Решение». Тесты —
  `hooks/__tests__/useFilterLabels.test.ts`, `FilterChips.test.tsx`.
- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (24.12.2026)** То же для списка мест
  (`PlacesDropdown`) в `useFilterLabels`: грузится только при чипе «место».
  В шторме он не участвовал (ключа нет в инвалидации наблюдений), но это тот же
  лишний запрос ради подписи чипа на каждом экране с территорией. Выбранные
  значения `FilterChips` теперь передаёт объектом `{ place, species }`. Цена
  та же: при выборе места чип может долю секунды показывать «...».

Не делаем сейчас (решение пользователя, без карточки):

- Diary/Place инвалидируют так же (`refetchType: "all"`), но их сохраняют
  поштучно, шторма там не видели.
- Дубль дерево/плоский чеклист (№2): один ключ и плоский вид через `select` —
  экономит запрос только когда закэшированы оба вида.
- `BirdOfDay` (№11) зависит от наблюдений только полем `user_seen_state`
  (бэкенд считает `user_last` по виду дня, `myapi/views.py`
  `BirdOfDayViewSet.today`) — можно инвалидировать, только если создан вид дня.
  После отписки Main это и так ни одного запроса за сохранение.

## Попутно (не задачи, решение за пользователем)

- **Группировка в Sentry** → [Notion #513](https://app.notion.com/p/440550193423813189e9f595322cc951) **СДЕЛАНО (24.12.2026).** `reportToSentry`
  (`services/api.ts`) звал `captureMessage` из одного места, Sentry группировал
  по стеку — все 4xx всех эндпоинтов лежали в одном issue REACT-NATIVE-B. Теперь
  у каждого события `fingerprint: ["api", method, route, outcome]`, где
  `route` — путь без языкового префикса, query и id (`services/apiRoute.ts`:
  числа и uuid → `:id`, слаги `/api/taxon/`, `/api/territory/`, `/api/page2/`,
  `/myapi/push-token/` → плейсхолдер), `outcome` — статус, `timeout` или
  `network error`. Те же `api_url` (= route), `http_method`, `http_status`
  ставятся тегами для всех статусов, не только для 5xx. Исключение — ответа
  нет совсем (`timeout`, `network error`): `fingerprint: ["api", outcome]`,
  без метода и маршрута. Плохая связь — свойство сети, а не эндпоинта: за
  месяц до фикса ~60 таких предупреждений по ~20 эндпоинтам, и с разбивкой
  по маршруту каждый стал бы своим issue (решение 24.12.2026). Маршрут
  остаётся в теге `api_url`. Тесты —
  `services/__tests__/apiRoute.test.ts`, «grouping» в `api.test.ts`.
  После выкатки старые REACT-NATIVE-B/D/J перестанут получать события, новые
  придут отдельными issues по эндпоинтам. Новый templated-путь с текстовым
  сегментом надо добавить в `SLUG_PREFIXES`, иначе каждый слаг станет своим
  issue.
- **Группировка «Cache fallback masked …»** → [Notion #513](https://app.notion.com/p/440550193423813189e9f595322cc951) **СДЕЛАНО (24.12.2026).**
  `serveFromCache` (`services/cacheFallback.ts`) тоже звал `captureMessage` из
  одной строки — все источники и причины лежали в REACT-NATIVE-T. Теперь
  `fingerprint: ["cache-fallback", source, fallback_reason, http_status]`;
  `source` — имя читателя или постоянный URL из `fetchAbstract`, id в нём нет.
  По той же причине, что у API, `unreachable` (сеть есть, ответа нет)
  группируется без источника: `["cache-fallback", "unreachable"]`, `source`
  остаётся тегом. Тесты — «groups by source, reason and status» и «groups a
  no-response fallback by reason only…» в `cacheFallback.test.ts`.
- **Push-токен в событиях Sentry** → [Notion #513](https://app.notion.com/p/440550193423813189e9f595322cc951) **СДЕЛАНО (24.12.2026).**
  `unregisterPushToken` шлёт `DELETE /myapi/push-token/<token>/`, и токен уходил
  в Sentry дважды: в тексте и `extra.url` нашего предупреждения
  (`reportToSentry`) и в автоматическом xhr/http-breadcrumb, который Sentry
  пишет на каждый запрос и прикладывает к любому следующему событию.
  `redactApiUrl` (`services/apiRoute.ts`) заменяет сегмент на `:token`; им
  пользуются `reportToSentry` (весь `url`, что уходит в Sentry) и
  `beforeBreadcrumb: scrubBreadcrumb` в `services/sentry.ts`. id в URL
  оставлены: по ним находят запись. Тесты — `apiRoute.test.ts`,
  `sentry.test.ts`, «never puts the push token into the event» в `api.test.ts`.
  Новый путь с секретом в сегменте — добавить в `SECRET_SEGMENT`.
- **Вход через Google: ошибка уходила в Sentry дважды** → [Notion #515](https://app.notion.com/p/440550193423816c9ad0e792f5aa9c7f) **СДЕЛАНО (24.12.2026).**
  `LoginWithGoogle` (`util/auth.ts`) вызывал `captureException` на любую
  ошибку, в том числе на таймаут, обрыв сети и 5xx `POST /auth/google/`,
  которые уже отправил (или намеренно пропустил офлайн) интерцептор. Второе
  событие попадало в отдельный issue с текстом тоста в заголовке — REACT-NATIVE-H
  «Сервер долго отвечает», 16 событий с июня, в одном trace с
  REACT-NATIVE-J. Теперь при `isTimeout` / `isNetworkError` / `isServerError`
  ошибка только пробрасывается. Ошибки Google SDK, «missing tokens» и
  400/401 (интерцептор их не отправляет) уходят как раньше. Тесты —
  «rethrows … without a second Sentry event» и «still reports a refused
  backend call…» в `util/__tests__/auth.test.ts`.
- **Проверка OTA без сети** → [Notion #516](https://app.notion.com/p/440550193423810484f9c036c1de8d72) **СДЕЛАНО (24.12.2026).**
  Проверка обновления при старте пропускала ошибку, только если в тексте
  есть «network». Без сети expo-updates отвечает «Failed to check for
  update» / «Failed to download new update», и офлайн-старт попадал в
  Sentry (REACT-NATIVE-N, 22 события у 3 пользователей, `online: false`).
  Проверка вынесена из IIFE в `App.tsx` в `services/otaUpdate.ts`
  (`checkForOtaUpdate`), чтобы её можно было покрыть тестом. Перед отправкой
  она ждёт реального показания NetInfo (`waitForNetworkState`) и молчит
  офлайн. Тест — `services/__tests__/otaUpdate.test.ts`.
- **Source maps — ложная тревога (проверено 24.12.2026).** Подсказка Sentry
  «`main.jsbundle` / `index.android.bundle` doesn't match the source map found
  by debug ID» висит на всех событиях, но карты применяются: кадры кода
  приложения и библиотек символизированы, с исходными строками. Строки
  `services/api.ts:96/157/202/279` из событий 26.08.0 (+19 Android, +22 iOS)
  в точности совпадают с кодом `58e4941`. Не размечены только кадры пролога
  бандла (`line 1, col < 9000`: `tryCallOne`, `tryCallTwo`, `spawn`, `step` —
  полифилл Promise и регенератор), и подсказка срабатывает на них. Чинить
  нечего. После релиза 26.12.0 проверить, что в событиях новой runtime кадры
  `services/…` так же символизированы (`STORE_RELEASE_STEPS.md`, «Sentry:
  sourcemaps и релиз под новую runtime»). Нюанс: `npm run update:*` с
  `--upload-source-maps` грузит карты в EAS (Observe, `OBSERVE_PLAN.md`), а
  в Sentry, насколько видно из скриптов, ничего не отправляет. Все
  просмотренные события пришли со встроенного бандла (`is_embedded_launch:
  true`), события с OTA-бандла не проверялись. Если у них кадры окажутся
  минифицированными, карты OTA грузятся в Sentry отдельно:
  `npx sentry-expo-upload-sourcemaps dist` после `eas update`.

## Проверка после выкатки

- [x] → [Notion #511](https://app.notion.com/p/43f55019342381aabf3fca3f110164a1) **СДЕЛАНО (28.12.2026)** В Sentry (REACT-NATIVE-B) у релиза с фиксом нет серий
  `GET /myapi/{observation2,diary2,place2}/<id>/ → 404` сразу после `DELETE`
  того же id.
- [x] → [Notion #512](https://app.notion.com/p/43f5501934238199820aede1ab4a0d6c) **СДЕЛАНО (28.12.2026)** В Sentry (REACT-NATIVE-B, REACT-NATIVE-T) у релиза с фиксом
  нет серий `→ 429`. Вручную: добавить 10–15 видов из чеклиста подряд — в
  breadcrumbs после каждого `POST /observation2/` один `GET /checklist2/`.
- [x] → [Notion #513](https://app.notion.com/p/440550193423813189e9f595322cc951) **СДЕЛАНО (28.12.2026)** В Sentry после выкатки: API-предупреждения и «Cache fallback
  masked» приходят отдельными issues по эндпоинту/источнику; старые
  REACT-NATIVE-B/D/J/T перестали получать события — закрыть их. Поиск по
  `push-token` в событиях нового релиза не находит токенов. Таймауты и обрывы
  сети — одним issue на `timeout` и одним на `network error`, а не по
  эндпоинтам; так же `Cache fallback masked no response` — одним issue.
- [x] → [Notion #515](https://app.notion.com/p/440550193423816c9ad0e792f5aa9c7f) / [Notion #516](https://app.notion.com/p/440550193423810484f9c036c1de8d72) **СДЕЛАНО (28.12.2026)** В Sentry у релиза с фиксом нет новых событий
  REACT-NATIVE-H и событий REACT-NATIVE-N с `online: false`; после этого
  закрыть оба issue.
