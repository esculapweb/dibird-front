# EAS Observe: метрики производительности из продакшена → [Notion #437](https://app.notion.com/p/3c85501934238012b5c5f0dfd91cf4c3) — СДЕЛАНО (2026-12-23), осталась проверка на сборке (этап 2)

## Context

[EAS Observe](https://docs.expo.dev/eas/observe/introduction/) собирает с реальных
устройств время запуска (cold/warm), загрузку бандла, время до первого рендера
(TTR) и до интерактивности (TTI), ошибки JS и нативные краши. Каждая сборка и
OTA-апдейт ставит отметку на таймлайне, так что регресс видно с точностью до
релиза. Sentry уже ловит ошибки, но метрик запуска и навигации у нас нет совсем:
мы не знаем, сколько на реальных телефонах стоят миграции БД, восстановление
кэша react-query и сплэш (`App.tsx`, `appInitPromise`).

Бесплатный план — 100 000 событий в месяц (по документации ≈10k MAU), дальше по
факту использования. Данные хранятся ~90 дней.

Пакет `expo-observe` установлен коммитом `c8f697a` (16.11.2026), сейчас
`~57.0.29`. Модуль нативный: **без новой нативной сборки ничего не заработает**,
OTA его не доставит. В Expo Go не работает, а debug-сборки по умолчанию ничего
не отправляют (`dispatchInDebug: false`): проверять можно только на
preview/production-билде.

## Решения

- **React Navigation, а не expo-router.** Интеграция `react-navigation` даёт
  `cold_ttr` / `warm_ttr` на каждый маршрут и `routeName` у TTI. Вместо
  `ObserveNavigationContainer` выбран `ObserveNavigationProvider`: контейнер
  заводит собственный ref и отдаёт наружу только прокси, а Sentry
  (`registerNavigationContainer`), навигация из пушей, промпт отзыва и
  `useApiError` держат общий `services/navigationRef`. Поэтому сам
  `navigationRef` переведён с `createRef` на `createNavigationContainerRef`:
  провайдер подписывается через `addListener`/`getRootState`/`isReady` раньше,
  чем смонтируется контейнер, и container ref буферизует подписки. `.current`
  остался обычным свойством с сеттером, тесты, которые его подменяют, не
  менялись.
- **Типы.** `NavigationContainerRefLike` в expo-observe строже, чем `EventArg`
  React Navigation (там `data` опционален), так что ref передаётся через
  приведение типа. Библиотека делает то же внутри своего
  `ObserveNavigationContainer`.
- **Без корневого error boundary.** `ObserveRoot` без `errorBoundaryFallback`:
  корневой boundary подменил бы падение по умолчанию, на которое рассчитан
  Sentry. Ошибки рендера всё равно доходят до Observe через глобальный
  `ErrorUtils` (обработчик Observe вызывает предыдущий, Sentry не теряет
  ничего), но без component stack.
- **Секреты в параметрах маршрутов.** Интеграция отправляет все параметры
  сфокусированного экрана. `filteredParams` вырезает `uid`, `token` (сброс
  пароля), `key` (подтверждение почты), `email`, `prefillEmail` (Login,
  CheckEmail, ForgotPassword). Если параметр вырезан, скрывается и URL метрики.
- **Окружение** берётся из `EXPO_PUBLIC_ENV`, как у Sentry.
- **Конфиг вызывается один раз** (`services/observe.ts`, `initObserve()` рядом с
  `initSentry()` в `App.tsx`): `Observe.configure` каждый раз заменяет конфиг
  целиком, а включать интеграцию после монтирования провайдера нельзя.

## Этапы

### 1. Подключение в JS — СДЕЛАНО (2026-12-21)

- `services/observe.ts`: `initObserve()`, интеграция `react-navigation` с
  `filteredParams`.
- `App.tsx`: `initObserve()` на уровне модуля, корень обёрнут в `<ObserveRoot>`
  (отметка первого рендера).
- `services/navigationRef.ts`: `createNavigationContainerRef`.
- `navigation/Navigation.tsx`: `NavigationContainer` внутри
  `ObserveNavigationProvider`.
- `jest.setup.js`: глобальный мок `expo-observe` и
  `expo-observe/integrations/react-navigation` (нативного модуля в jest нет).

### 2. Нативная сборка и проверка доставки

**Решение пользователя (2026-12-23):** проверка — на прод-сборке 26.12.0 в
TestFlight после отправки на ревью, отдельной preview-сборки под это не
делаем. Пункты ниже — что именно смотреть на ней. Карточка переведена в
To Release 23.12 до этой проверки: код в релизе, а проверить можно только на
сборке (как #470). Если проверка найдёт проблему, это будет новый баг.


- Preview-сборка на обе платформы, несколько холодных запусков и переходов,
  свернуть приложение (отправка идёт при уходе в фон). Убедиться, что в
  дашборде Observe (вкладка проекта на expo.dev) или в
  `eas observe:metrics-summary` появились `cold_launch`, `bundle_load`,
  `cold_ttr`/`warm_ttr` по маршрутам. Проверить, что в `routeParams` нет
  ничего из `filteredParams` (открыть ссылку сброса пароля).
- Прогнать e2e (`RELEASE_CHECKLIST.md` §1): затронут общий
  `navigationRef`, на нём держатся пуши, cold-start-роутинг и промпт отзыва.
- На этой же сборке — проверка символикации из этапа 4 (лог сборки, Observe
  debug symbols, тег «Symbolicated», стектрейсы в Sentry).
- По данным этой сборки решить открытые вопросы (квота, TTI на остальных
  стартовых экранах — этап 3, двойной учёт ошибок).

### 3. TTI (`markInteractive`) — СДЕЛАНО (2026-12-21)

**Решение (пользователь, 2026-12-21): TTI — первый кадр с данными из кэша.**
Ответ сервера не ждём: на тёплом старте react-query отдаёт восстановленный кэш,
и именно этот кадр пользователь видит как «готово».

Как считает интеграция (по исходникам `expo-observe` 57.0.29,
`integrations/react-navigation`):

- Общий TTI запуска засчитывается по первому `markInteractive` за запуск, и
  только от экрана **в фокусе**: смонтированный под стеком `Main` при
  восстановленном стеке TTI не перехватит.
- Кроме того, на каждый переход пишется своё событие `navigation.tti` для
  маршрута, один раз на навигацию. Это расходует квоту (см. «Открытые
  вопросы»).

Сделано: `<ObserveInteractiveMarker />` (срабатывает один раз при монтировании).
На экранах деталей он стоит в основной ветке рендера, после ранних `return` со
скелетоном.

- `Main`: рендерится при появлении `dataStats` (из кэша или из сети). Остальные
  виджеты дашборда грузятся сами и в TTI не входят. Тесты:
  `screens/__tests__/MainScreen.test.tsx`.
- `Welcome`, `Login`: статичные, метка на первом кадре.
- `SpeciesDetail`, `ObservationDetail`, `CommunityDetail`, `PlaceDetail`: первый
  кадр после скелетона. У `CommunityDetail` для своего наблюдения (`is_owner`)
  метки нет: экран держит скелетон и уходит на `ObservationDetail`, который
  отметит сам.

В TTI-событие автоматически попадают медленные и замёрзшие кадры и сводка
сетевых запросов: отдельной метрики frame drops нет.

Не покрыто, решить по данным этапа 2:

- Остальные цели пушей: `Community`, `Achievements`, `Notifications`,
  `Checklist`, `Rating`, `PhotoRating`, `Settings`.
- Остальные экраны из deep links (`SHARED_LINK_SCREEN_NAMES`) и любой экран
  восстановленного стека (`NAV_STATE` в `navigation/Navigation.tsx`). Если
  холодный старт открылся на экране без метки, TTI запуска для этой сессии не
  будет, а `cold_ttr` будет. Дашборд покажет, какие маршруты реально стартовые.

### 4. Символикация — СДЕЛАНО (2026-12-21), проверить на первой сборке

Без загрузки символов нативные стектрейсы нечитаемы. Android собирается с R8
full mode (`PLAY_INSIGHTS_PLAN.md`), JS-бандл минифицирован. Символикация
выполняется при просмотре, поэтому поздняя загрузка исправляет и уже
записанные краши.

Сделано:

- `eas.json`, профили `preview` и `production`: `uploadSourceMaps: true`
  (уровень профиля) и `uploadDebugSymbols: true` в `android` (R8 `mapping.txt`)
  и `ios` (dSYM). `development` не трогали: debug-сборки в Observe ничего не
  отправляют. dSYM для Hermes Expo предоставляет сам.
- `cli.version` поднят до `>= 28.3.0`: Android-ключ появился в 28.3.0 (iOS —
  28.1.0). Проверено: eas-cli 27.10.0 отвергает такой `eas.json` целиком
  («`uploadDebugSymbols` is not allowed»), 28.5.0 принимает. Глобальный
  eas-cli обновлён до 28.5.0 — СДЕЛАНО (2026-12-22).
- `update:production` / `update:preview` в `package.json`: добавлен
  `--upload-source-maps` (флаг на каждый апдейт; `STORE_RELEASE_STEPS.md`
  публикует OTA только через эти скрипты).
- Мешающих R8-правил нет: `-renamesourcefileattribute` у нас не задан, а он
  ломает сопоставление по `pg_map_id`.

Рядом работает Sentry: его Gradle-плагин сам грузит ProGuard mapping, а metro
(`getSentryExpoConfig`) добавляет в бандл debug ID. Документация Expo о
совместной работе с Sentry ничего не говорит. Конфликта не ожидаем: оба
сервиса читают одни и те же артефакты и не меняют их. Но это нужно проверить
на первой сборке.

Проверка на первой облачной сборке:

- В логе сборки нет предупреждений о неудачной загрузке source map или
  символов (сборка при сбое не падает, только предупреждает).
- Expo dashboard → Project settings → Observe debug symbols: есть записи
  с этой сборкой в «Uploaded by».
- Краш или JS-ошибка в Observe → Errors показывается с тегом «Symbolicated»,
  без «Missing debug symbols». Заодно убедиться, что Sentry по-прежнему
  показывает читаемые стектрейсы.

### 5. Приватность и сторы — СДЕЛАНО в репозитории (2026-12-21), консоли и политика — руками при релизе

Источник —
[store-privacy-declarations](https://docs.expo.dev/eas/observe/reference/store-privacy-declarations/).

**Что Observe собирает при нашей конфигурации.** В каждой записи: client ID
установки (случайный, не из железа и не из аккаунта, сбрасывается при
переустановке), ID сессии, модель устройства, ОС, язык, версия приложения,
канал и ID апдейта, версии SDK. При каждой отправке Expo сохраняет IP и
выведенную из него страну. Метрики запуска и навигации (имена маршрутов и
параметры за вычетом `filteredParams`), TTI с батареей, температурой, сетью и
хостом самого медленного запроса, JS-ошибки и нативные краши. Network traces,
события, `reportFeedback` и глобальные атрибуты мы не включаем. Хранение —
~90 дней (до 93).

**Not linked.** Observe не получает ни ID пользователя, ни почту, поэтому все
типы заявляются как не связанные с личностью. Чтобы это осталось правдой,
запрет передавать в Observe данные аккаунта записан комментарием в
`services/observe.ts`. Если когда-нибудь понадобится атрибут с пользователем,
сначала нужно переделать декларации.

Сделано в репозитории:

- **iOS privacy manifest** (`app.config.js` → `ios.privacyManifests`). Под
  `expo-observe` несёт свой `PrivacyInfo.xcprivacy` (Crash Data, Performance
  Data, Other Diagnostic Data, Device ID, Product Interaction; all not linked,
  not tracking; плюс required-reason UserDefaults). Coarse Location (страна по
  IP) в нём нет, и Expo велит добавить её в манифест приложения: добавлена
  с целью Analytics. С #502 (2026-12-23) это одна запись **linked** с целями
  App Functionality + Analytics: тот же тип собирает и наш бэкенд (район
  алертов аккаунта), а у типа в анкете один ответ на всё приложение. Prebuild сливает её с манифестом шаблона
  (`mergePrivacyInfo` в `@expo/config-plugins`), а не затирает.
  Проверено: `npx expo config` отдаёт эту секцию.
- **`STORE_RELEASE_STEPS.md`**: разовые подпункты с точными ответами в §1 п. 1
  (App Privacy), §2 п. 1 (Data safety) и шаг про политику в §0.

Осталось руками при релизе первой сборки с `expo-observe`:

- Анкеты в App Store Connect и Play Console — по `STORE_RELEASE_STEPS.md`.
  Главное изменение в Google: Approximate location становится required.
- Политика конфиденциальности на проде (`api.StaticPageMeta`, страница
  `privacy`, en и ru; процедура — `MODERATION_PLAN.md` §4). Сейчас Expo там
  только сервис пушей. Правки, в разделах по текущему тексту:

  **en**

  - §2 (данные из приложения), после пункта «Crash reports»:
    > **Performance and diagnostics** — app start-up and screen loading
    > times, crash and error reports, device model, operating system, app
    > version, a random installation identifier and the country derived from
    > your IP address, collected via Expo's EAS Observe to find and fix slow
    > or failing parts of the app. This data is not linked to your account.
  - §4, пункт Expo — заменить на:
    > **Expo** (Expo Application Services / 650 Industries, Inc.) — used to
    > deliver push notifications and to monitor app performance and crashes
    > (EAS Observe). Your push token is shared with Expo to deliver
    > notifications; performance and crash data is collected with a random
    > installation identifier, not your account. See: expo.dev/privacy.
  - §5 (сроки), после пункта про Sentry:
    > **Performance and diagnostics data** — retained by Expo for up to 90
    > days.
  - §9: «third-party providers such as Google and Sentry» → «such as Google,
    Sentry and Expo».

  **ru**

  - §2, после пункта «Отчёты об ошибках»:
    > **Производительность и диагностика** — время запуска приложения и
    > загрузки экранов, отчёты о сбоях и ошибках, модель устройства,
    > операционная система, версия приложения, случайный идентификатор
    > установки и страна, определённая по IP-адресу; собираются через EAS
    > Observe от Expo, чтобы находить и исправлять медленные и сбойные места
    > приложения. Эти данные не связаны с вашим аккаунтом.
  - §4, пункт Expo — заменить на:
    > **Expo** (Expo Application Services / 650 Industries, Inc.) —
    > используется для доставки push-уведомлений и для мониторинга
    > производительности и сбоев приложения (EAS Observe). Push-токен
    > передаётся в Expo для доставки уведомлений; данные о
    > производительности и сбоях собираются со случайным идентификатором
    > установки, а не с вашим аккаунтом. См.: expo.dev/privacy.
  - §5, после пункта про Sentry:
    > **Данные о производительности и диагностике** — хранятся Expo не
    > дольше 90 дней.
  - §9: «(Google, Sentry)» → «(Google, Sentry, Expo)».
  - «Last updated» / «Последнее обновление» — дата переноса.
    Effective date и `TERMS_VERSION` не трогаем по той же логике, что в
    `MODERATION_PLAN.md` §4: правка добавляет обработчика, а не меняет сделку.

## Открытые вопросы

- **Квота.** Интеграция навигации пишет событие на каждый переход, а не только
  на запуск. Если 100k/месяц не хватит, есть `sampleRate` (детерминирован для
  установки) и `ignoredMetrics`. Решаем по реальному расходу после этапа 2.
- **Двойной учёт ошибок с Sentry.** В версии 57 опции `errorHandlingEnabled` нет
  (появилась позже), так что JS-ошибки пишутся в оба места. Пока это не мешает:
  Observe-квота делится с метриками, следить по факту. С SDK 58 (28.12.2026)
  опция доступна, не включали.
- **Согласие пользователя (consent)** — решено и сделано, раздел ниже.

## Согласие на аналитику → [Notion #536](https://app.notion.com/p/445550193423817b940dcdb6f0d7c60b) — СДЕЛАНО (2026-12-29), осталась проверка на релизной сборке

**Решение пользователя (29.12.2026):** спрашиваем всех до начала сбора, один
ответ действует и на Firebase Analytics, и на EAS Observe. Тумблер — только
способ передумать.

Почему одного тумблера мало (разбор не юриста, при сомнениях — к польскому
юристу по RODO/PKE):

- оператор зарегистрирован в Польше. Ст. 399 PKE (Dz.U. 2024 poz. 1221)
  разрешает хранить и читать данные на устройстве только после информирования
  и согласия; ст. 400 отсылает к требованиям GDPR, то есть включённый по
  умолчанию тумблер согласием не считается. Штрафует UKE (ст. 444, 446), за
  персональные данные отвечает UODO;
- EDPB Guidelines 2/2023: то же правило действует для приложений и SDK;
- EU user consent policy Google требует согласия, записи о нём и способа отзыва;
- послабление для обезличенной статистики (Digital Omnibus) на 29.12.2026 не
  принято, а наши события связаны с ID аккаунта.

Почему всех, а не только Европу: сайт делает так же, причины — в шапке
`consent.js` бэкенда.

**Как устроено** (`services/analyticsConsent.ts`):

- нативно оба сборщика выключены: `firebase.json`
  (`analytics_auto_collection_enabled: false`) и плагин `expo-observe` с
  `consent: "not-granted"` в `app.config.js`. Нужна новая нативная сборка: в
  сборках 27.01.0 от 29.12.2026 этого нет;
- вопрос (`screens/AnalyticsConsentScreen.tsx`) показывается вместо навигатора,
  до Welcome. В онбординг не поставлен: гости его не видят. Политика
  открывается внутри экрана: ссылку `/privacy/` на Android перехватывает само
  приложение;
- действующих пользователей тоже спрашиваем. Firebase помнит «включено» с
  прошлых версий, поэтому сбор выключается первым шагом инициализации. До этого
  шага, доли секунды при первом запуске после обновления, он ещё включён: из JS
  раньше не успеть;
- ответ хранится в AsyncStorage (`analytics_consent`: ответ, версия вопроса,
  дата) и переживает выход из аккаунта. Поменялись цели или получатели —
  поднять `CONSENT_VERSION`, вопрос покажется снова;
- передумать: «Настройки → Приватность», у гостя — в боковом меню. При отказе
  идентификатор Firebase и данные Observe на устройстве удаляются;
- после «да» user ID и свойства отправляются повторно: контексты сообщают их при
  старте, когда сбор ещё выключен. `install_referrer` тоже ждёт согласия.

**Последствия для отчётов:** часть людей откажется, а метрики самого первого
запуска в Observe не попадут — согласия в этот момент ещё нет.

**Sentry этим ответом не покрыт** и работает всегда, с `sendDefaultPii: true`.
Это сказано в политике. Решение пользователя (29.12.2026): продолжаем собирать,
отдельной карточки не заводим.

## Вне #437: privacy manifest самого приложения → [Notion #502](https://app.notion.com/p/43d5501934238193bbfbd97ed89ee945) — СДЕЛАНО (2026-12-23)

Сделано: в `ios.privacyManifests` (`app.config.js`) девять типов — Email,
Name, User ID, Device ID, Precise Location (места, 4 знака), Coarse Location
(алерты, 2 знака; страна по IP для Observe), Photos or Videos, Other User
Content, Product Interaction. Все linked (Firebase получает наш user ID через
`setAnalyticsUserId`), tracking нет. Audio нет: диктовка только на устройстве.
Проверено `npx expo prebuild --clean -p ios`: все девять в
`PrivacyInfo.xcprivacy`. Required-reason API в манифесте приложения теперь
пусто — шаблон SDK 57 их не кладёт, их декларирует сам React Native
(`React/Resources/PrivacyInfo.xcprivacy`: UserDefaults, FileTimestamp). Та же
таблица — в анкете App Privacy, `STORE_RELEASE_STEPS.md` §1.

Ниже — исходная постановка.

Найдено на этапе 5 (2026-12-21). В `PrivacyInfo.xcprivacy` приложения
(prebuild-шаблон плюс `ios.privacyManifests` в `app.config.js`) нет ни одного
`NSPrivacyCollectedDataTypes` для данных, которые собирает наш собственный код.
Есть только required-reason API шаблона (UserDefaults, FileTimestamp,
SystemBootTime) и запись Coarse Location от Observe. Поды (Firebase, Sentry,
expo-observe) декларируют своё сами.

Анкета App Privacy заполняется руками, поэтому ревью это вряд ли блокирует.
Но Apple ждёт, что манифест приложения описывает его собственный сбор, а
privacy report, собранный из манифестов, расходится с анкетой.

Что сделать:

- Инвентаризация того, что приложение отправляет на наш бэкенд, со связью с
  аккаунтом и целями: почта и имя (аккаунт), user ID, геолокация (алерты,
  сортировка мест; проверить, Precise или Coarse уходит на сервер),
  фото наблюдений и аватара (Photos or Videos), импорт eBird (Other User
  Content), наблюдения, дневники, места (Other User Content), push-токен.
  Источник правды — текущая анкета App Privacy (`STORE_RELEASE_STEPS.md` §1
  п. 1–2) и раздел 2 политики на dibird.com.
- Дописать их в `ios.privacyManifests.NSPrivacyCollectedDataTypes`.
  Учесть: `mergePrivacyInfo` при совпадении типа только объединяет цели, а
  `Linked` берёт из первой записи. Поэтому для Coarse Location надо решить,
  одна ли это запись (linked, если на сервер уходит локация аккаунта) с целями
  App Functionality и Analytics, а не две.
- Проверить результат после `npx expo prebuild --clean -p ios` и сверить с
  анкетой.
