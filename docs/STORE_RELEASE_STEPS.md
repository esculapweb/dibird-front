# Публикация релиза в App Store и Google Play

План релиза и порядок действий в консолях магазинов. Тестовый гейт подробно
описан в `RELEASE_CHECKLIST.md`, здесь — что из него обязательно именно для
этого релиза.

Составлено под релиз **26.12.0** (23.12.2026). Предыдущая стор-версия —
**26.08.0** от 01.08.2026. Пункты с пометкой «разово» относятся к этому
релизу. Остальное повторяется от релиза к релизу. Статусы задач ведутся в
Notion, здесь — только «как» и «почему».

## Объём релиза: что войдёт и что уже у пользователей

- **В сторах:** билд 26.08.0 (01.08.2026).
- **У пользователей поверх него:** OTA на runtime `26.08.0`, последний —
  05.11.2026 с коммита `58e4941`, это `master` на 23.12.2026, до мержа
  `staging` (`eas update:list
  --branch production`, `eas update:view <group> --json` → `gitCommitHash`).
  Через OTA уже пришли фото в наблюдениях, жалобы и блокировки, карта мест,
  места «хочу посетить», фильтры, свайпы в списках, вкладка «Редкости»,
  управление аккаунтом.
- **Только в `staging`:** с 06.11 по 23.12 — SDK 57 и RN 0.86, поворот
  экрана, Фотогод, диктовка, поиск на трёх языках, EAS Observe, R8, Install
  Referrer, запрос оценки, переделка офлайн-синка (`183a8d3`), новая иконка.
- **В бинарник 26.12.0 входит всё с 1 августа.** Поэтому для ревью, анкет
  и листингов изменения считаются **от 1 августа**: Apple и Google впервые
  видят фото, публичный контент и модерацию. Анкеты консолей в августе
  **не обновлялись** (подтвердил пользователь, 23.12.2026). Release notes —
  тоже всё с 1 августа (решение пользователя).

Принятые решения (23.12.2026): версия **26.12.0**; #502 входит в билд;
релиз выходит только после того, как доделаны #291, #75, #437; аудио в Data
safety сначала не заявляется (§2 п.1).

## Чек-лист релиза

### А. Доделать до сборки

- [x] → [Notion #291](https://app.notion.com/p/371550193423800fb9cdf2e02027ebbf)
  Диктовка — СДЕЛАНО (27.12.2026): полевой тест пройден (23.12).
  Android ниже 13 решён: кнопка скрыта (23.12).
  На реальном Android проверена 27.12: Android 10, dev-сборка, распознавание через сеть. Android 13+
  (на устройстве, без сети) не проверен, такого телефона нет. Ручной сценарий —
  `RELEASE_CHECKLIST.md` §4 «Диктовка видов в дневнике», прогнать на релизной сборке.
- [x] → [Notion #75](https://app.notion.com/p/3355501934238099b4b4edb472c22cf7)
  Фотогод — СДЕЛАНО (23.12.2026), включая ручную проверку EXIF на iOS и
  Android. Бэкенд-миграции `myapi/0063` и `0064` должны быть на проде **до**
  клиента.
- [x] → [Notion #437](https://app.notion.com/p/3c85501934238012b5c5f0dfd91cf4c3)
  EAS Observe — СДЕЛАНО (23.12.2026). Осталась проверка на сборке: доставка
  метрик и символикация на прод-сборке в TestFlight после отправки на ревью
  (`OBSERVE_PLAN.md` §2).
- [x] → [Notion #502](https://app.notion.com/p/43d5501934238193bbfbd97ed89ee945)
  Privacy manifest — СДЕЛАНО (23.12.2026), таблица — §1 п.1.
- [x] → [Notion #498](https://app.notion.com/p/43d550193423817c9c01c44ed8ec9625),
  [Notion #499](https://app.notion.com/p/43d55019342381ecbb97d8bf3a8da37f),
  [Notion #501](https://app.notion.com/p/43d5501934238146bf54c8837594afdd),
  [Notion #503](https://app.notion.com/p/43e5501934238106b5ccd825668b0ce6)
  Бэкенд — СДЕЛАНО (22.12.2026). Должен быть на проде до сабмита.
- [x] → [Notion #506](https://app.notion.com/p/43f5501934238126a533c7183444220e)
  Политика и правила на прод — СДЕЛАНО: §0, деплоем бэкенда (Notion #510).
  Проверено 28.12.2026: `/privacy/`, `/terms/` и их `/ru/` на проде с датой
  23 декабря 2026.

### Б. Протестировать

Сначала `npx expo prebuild --clean`: `ios/` и `android/` в git не входят и
незаметно устаревают. Потом гейт `RELEASE_CHECKLIST.md` §1: `npm run
check`, `npm test`, полный e2e. **iOS и Android прогонять по очереди**,
параллельный прогон ни разу не завершился.

1. **Апгрейд поверх стора, два пути.** Ставится стор-версия 26.08.0, поверх
   неё TestFlight или internal testing.
   - Сначала стор-версия скачивает OTA от 05.11. На устройстве уже применены
     drizzle `0015`/`0016`, при обновлении выполнятся `0017`
     (`observation_photo.taken_at`) и `0018` (`profile.rating_push`).
   - Стор-версия без OTA (приложение не открывали с августа). Выполнятся
     сразу `0015`–`0018`.
   - В обоих случаях: старые наблюдения на месте, очередь синка цела,
     неотправленные офлайн-фото дозагружаются.
2. **Полный ручной регресс §2–5** — нативный слой сменился (SDK 57,
   RN 0.86, R8), поэтому проверяется и то, что пришло через OTA. Порядок:
   - вход через Google, Apple и email, пуши, deep links и App Links;
   - выбор и загрузка фото, карты MapLibre, аудио;
   - **офлайн-синк §3 — особенно тщательно**: переделка очереди мутаций
     (`183a8d3`) — самое крупное изменение логики в релизе.
3. **Android:**
   - smoke-прогон preview-APK обязателен (`eas build -p android --profile
     preview`): R8 optimization включён, а у MapLibre нет consumer-правил
     (`PLAY_INSIGHTS_PLAN.md` §1);
   - Pre-launch report в internal testing;
   - после prebuild: `compileSdk`/`targetSdk` не ниже 36 — явные значения
     из `app.config.js` убраны, теперь их задаёт SDK 57;
   - в манифесте есть `RECORD_AUDIO` и нет `READ_MEDIA_*`:
     `grep uses-permission android/app/src/main/AndroidManifest.xml`.
4. **Новые функции руками:**
   - **Диктовка:** iOS 17+ (своя языковая модель) и ниже, отказ в доступе к
     микрофону и к распознаванию, Android 13+; на Android 12 кнопки
     «Надиктовать» быть не должно;
   - **Фотогод:** фото с EXIF и без, пуш «вас обогнали» и его тумблер, жалоба
     «не тот вид»;
   - **поворот экрана** на телефоне и iPad (`supportsTablet: true`). Модалки
     на iOS открываются только в портрете — известно (`LANDSCAPE_STATUS.md`);
   - разовые вещи: запрос оценки после 3-го наблюдения, событие
     `install_referrer`, события в Firebase DebugView (#90), шторка #149 на
     свежей регистрации, уведомление «что нового» в колокольчике.
5. **Иконка (новая с 23.12):** adaptive и monochrome (themed icons на
   Android 13+), иконка уведомлений, splash в светлой и тёмной теме.
6. **Демо-аккаунт для ревью** (профиль `9386`): вход работает, пароль
   актуален.

## 0. Блокер: политика и правила на проде → [Notion #506](https://app.notion.com/p/43f5501934238126a533c7183444220e)

Фото, модерация и жалобы на проде есть с 05.11.2026 (`MODERATION_PLAN.md`
§4). **С 23.12.2026 тексты privacy и terms лежат файлами в репозитории
бэкенда** (`app/api/static_pages/<page>.<lang>.html`, Notion #510,
`/Users/esculapweb/Py/dibird/docs/static-pages.md`). На прод они попадают
**деплоем бэкенда**: `post_deploy.sh` запускает `manage.py
sync_static_pages`, а та пишет их в `StaticPageMeta.short` и сбрасывает кэш
`/api/page/`. Ручной перенос через админку больше не нужен: поле текста у
этих страниц теперь только для чтения.

Что изменилось под 26.12.0:

**Privacy:**
- §2.1:
  - «Imported eBird records»: что берётся из CSV; файл удаляется после
    импорта; записи приватные, их место другим не показывается;
  - «Photo capture date and fingerprint»: дата съёмки из EXIF, всё
    остальное, включая GPS, удаляется на устройстве; dHash для поиска дублей;
  - «Photo rating»: публичный фоторейтинг и коллекция, закрытый профиль
    скрыт, фото непубличных наблюдений — заглушкой, ежедневный снимок места
    для пуша и его тумблер;
  - «Voice dictation»: распознавание на устройстве, звук никуда не уходит,
    движок — ОС (Apple, на Android — системный сервис, обычно Google). На
    Android ниже 13 кнопки нет: там библиотека не гарантирует распознавание
    на устройстве (`hooks/useSpeechInput.ts`).
- §2.2 — «Performance and diagnostics» (EAS Observe) и «Install source
  (Android)».
- §2.4 — идентификатор Apple/Google мы проверяем на своих серверах (раньше
  ошибочно было «через Firebase Authentication»). В ru убран продублированный
  пункт про Google Analytics.
- §3 — цель «работа фоторейтинга».
- §4:
  - Firebase — только Firebase Analytics, события связаны с внутренним ID
    аккаунта (Firestore и Firebase Authentication не используются);
  - Expo — и пуши, и EAS Observe.
- §5 — сроки: данные Observe до 90 дней; данные фоторейтинга живут с фото,
  снимок места заменяется ежедневно. Аналитика больше не называется
  «анонимизированной».
- §9 — Expo в списке.
- «Last updated» — 23 декабря 2026.

**Terms:**
- §4.2 — ссылка на политику по https;
- §5 — запрет накрутки рейтингов;
- новый §6.1 «Photo Rating»: что засчитывается (±3 дня от даты наблюдения,
  дубли, модерация, фото без даты засчитывается), «не тот вид», видимость,
  честная игра и обжалование;
- «Last updated» — 23 декабря 2026.

Дату вступления в силу и `TERMS_VERSION` не трогаем, как в
`MODERATION_PLAN.md` §4: правки добавляют обработчиков и правила новой
функции, а не меняют сделку.

**На прод** — деплоем бэкенда до сабмита. **Перед первым таким деплоем**
сверить продовую админку с файлами: если прод правили руками после 05.11,
деплой эти правки затрёт (`docs/static-pages.md`, «Первый деплой»). После
деплоя открыть `/privacy/`, `/terms/`, `/ru/privacy/`, `/ru/terms/` и
проверить «Last updated: December 23, 2026».

## 1. App Store → [Notion #507](https://app.notion.com/p/43f55019342381229e56fc9a60599909)

**Анкеты — СДЕЛАНО (28.12.2026):** заполнены в консоли (подтвердил
пользователь). Privacy manifest в сборке iOS 23 совпадает с таблицей ниже.

### До сборки (App Store Connect, можно параллельно с билдом)

1. **App Privacy — разово, переответить целиком.** В августе анкету не
   обновляли, а с тех пор пришли фото (OTA) и Observe с Firebase user ID.
   Анкета должна совпадать с privacy manifest приложения
   (`ios.privacyManifests` в `app.config.js`, #502). У каждого типа один
   ответ на всё приложение. Если хотя бы один сборщик связывает тип с
   аккаунтом, тип **linked**. Tracking — «нет» везде.

   | Тип | Linked | Цели | Откуда |
   |---|---|---|---|
   | Contact Info → Email Address | да | App Functionality | аккаунт |
   | Contact Info → Name | да | App Functionality | профиль, вход через Apple/Google |
   | Identifiers → User ID | да | App Functionality, Analytics | аккаунт; Firebase `setUserId` |
   | Identifiers → Device ID | да | App Functionality, Analytics | Firebase app instance; client ID Observe |
   | Location → Precise Location | да | App Functionality | места: 4 знака после запятой (~11 м) |
   | Location → Coarse Location | да | App Functionality, Analytics | район алертов (2 знака, ~1 км); страна по IP (Observe) |
   | User Content → Photos or Videos | да | App Functionality | фото наблюдений и аватар |
   | User Content → Other User Content | да | App Functionality | наблюдения, дневники, места, импорт eBird, жалобы |
   | Usage Data → Product Interaction | да | Analytics | события Firebase; экраны Observe |
   | Diagnostics → Crash Data | нет | App Functionality | Sentry, Observe |
   | Diagnostics → Performance Data | нет | App Functionality | Sentry, Observe |
   | Diagnostics → Other Diagnostic Data | нет | App Functionality | Sentry, Observe |

   **Audio Data не заявляется:** диктовка работает с
   `requiresOnDeviceRecognition: true` (`hooks/useSpeechInput.ts`), звук
   с телефона не уходит. Камера по-прежнему снята (`cameraPermission:
   false`). Точная геолокация из фотографий не собирается: при
   перекодировке в JPEG EXIF отбрасывается, из него отдельно берётся только
   дата съёмки
   ([ObservationPhotoPicker.tsx](../components/Observation/ObservationPhotoPicker.tsx),
   `util/exifDate.ts`).
2. **Age Rating — разово.** Переответить: сейчас в сторе 4+, ожидаем **13+**.
   Это совпадает с Terms («от 13 лет»). Ответы — по определениям Apple на
   26.12.2026 ([Age ratings values and definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/));
   в отдельных странах (Австралия, Бразилия, Корея, Вьетнам) шкала своя.

   | Вопрос | Ответ | Почему |
   |---|---|---|
   | User-Generated Content | да | публичные наблюдения и фото |
   | Contests | Frequent | «compete for rankings»: рейтинги и Фотогод работают постоянно. Именно этот ответ даёт 13+ |
   | Social Media | нет | лента есть, но без лайков, комментариев и подписок. Ответ спорный: если ревью не согласится, поставить «да», в общей шкале это те же 13+ |
   | Messaging and Chat | нет | переписки между пользователями нет |
   | Shared Location | нет | показывается место наблюдения, а не где человек сейчас |
   | Unrestricted Web Access | нет | встроенного браузера нет, ссылки открываются во внешнем |
   | Advertising | нет | рекламы нет |
   | Parental Controls, Age Assurance | нет | таких функций нет |
   | Остальное (насилие, секс, азартные игры, медицина и т. д.) | нет / None | такого контента нет |

3. **Guideline 1.2 (UGC)** Apple проверяет впервые. Что есть:
   - согласие с правилами и zero tolerance —
     [AuthAgreement.tsx](../components/Auth/AuthAgreement.tsx) + §5–6 terms;
   - жалоба — меню «⋯» у наблюдения, профиля и полноэкранного фото
     ([useModeration.tsx](../hooks/useModeration.tsx)), плюс «не тот вид» у фото;
   - блокировка — те же меню, снятие в
     [BlockedUsersScreen.tsx](../screens/BlockedUsersScreen.tsx);
   - реакция за 24 часа — §6 и §15 terms.

   **Слабое место — нет фильтрации при загрузке** (`MODERATION_PLAN.md` §3).
   Если придёт отказ по 1.2, то почти наверняка по нему.
4. **App Review Information.** Демо-аккаунт — профиль `9386`
   (`APP_REVIEW_PROFILE_ID` в `screens/SettingsScreen.tsx`), с рабочим
   паролем. Notes — текст §4.3, разово переписан: прежний утверждал, что
   микрофон не используется.
5. **Донат.** «Поддержать проект» открывает страницу сайта во внешнем
   браузере, IAP не нужен (обоснование — `util/openDonatePage.ts`). Если
   ревью прицепится к 3.1.1, отвечать этим.
6. **Export compliance** не трогать: `ITSAppUsesNonExemptEncryption: false`.

- **Русская локализация в iOS-сборке — СДЕЛАНО (26.12.2026)** →
  [Notion #526](https://app.notion.com/p/44255019342381279bcae2a7ef57b4cf).
  Плагин `withLocationStrings` писал `en.lproj`/`ru.lproj` на диск, но не
  добавлял их в проект Xcode: запросы на русском iPhone были английскими, App
  Store показывал только английский язык. Теперь строки идут через штатный
  `locales` Expo (`LOCALES` в `app.config.js`), плагин удалён. Русские тексты
  геолокации (пуши, координаты на сервере), фото и Face ID — новые. Проверено
  сборкой для симулятора с русской системой. OTA это не доставит, только
  новая нативная сборка после `prebuild --clean`.

### Сборка и отправка

7. `npx expo prebuild --clean`, проверить `ios/<app>/PrivacyInfo.xcprivacy`:
   девять типов из таблицы выше (кроме Diagnostics — их декларируют поды
   Sentry и Observe). Required-reason API в манифесте приложения пусто: их
   декларирует React Native в своём манифесте.
   Там же в `Supporting/` должны лежать `en.lproj` и `ru.lproj`.
   После релиза в App Store в списке языков должен появиться русский (#526).
8. `eas build -p ios --profile production` — `buildNumber` поднимается сам,
   версия берётся из `app.config.js` (**26.12.0**, совпадает с
   `package.json`).
9. `eas submit -p ios --profile production`.
10. **TestFlight поверх стор-версии обязателен** — оба пути апгрейда из
    раздела Б, п.1. На этой же сборке проверить Observe (#437).

### Версия и ревью

11. `+ Version` → 26.12.0 → **What's New** (§4.1), en и ru — каждый в своей
    языковой вкладке. Promo text меняется без ревью, текст
    («Photo Year 2027») и остальные поля — в [STORE_LISTINGS.md](STORE_LISTINGS.md).
12. Скриншоты — §5.
13. Прикрепить билд, на вопрос про IDFA ответить «нет». Включить **Phased
    Release for Automatic Updates** (7 дней), затем Submit for Review.

## 2. Google Play → [Notion #507](https://app.notion.com/p/43f55019342381229e56fc9a60599909)

**Анкеты — СДЕЛАНО (28.12.2026):** заполнены в консоли (подтвердил
пользователь). В манифесте сборки Android 21 есть `AD_ID` и `RECORD_AUDIO`,
`READ_MEDIA_*` нет.

### До сборки (Play Console)

1. **Data safety — разово, переответить.** Для каждого типа: encrypted in
   transit, удаление — через удаление аккаунта в приложении, ссылка для формы —
   `https://dibird.com/delete-account/`. «Shared» не ставить там, где данные
   видят только наши пользователи внутри приложения.
   - **Personal info → Email address, Name, User IDs:** collected, required,
     App functionality, Account management; User IDs — ещё и Analytics;
   - **Location → Precise location:** optional (места), App functionality;
   - **Location → Approximate location:** **required** — страна по IP от
     Observe собирается всегда; App functionality (алерты), Analytics;
   - **Photos and videos → Photos:** optional, App functionality;
   - **App activity → App interactions:** Analytics (Firebase, Observe);
     **Other user-generated content:** наблюдения, дневники, места, импорт,
     жалобы — App functionality;
   - **App info and performance → Crash logs, Diagnostics:** Analytics,
     App functionality (Sentry, Observe);
   - **Device or other IDs:** Analytics (Firebase app instance, Observe);
   - **Audio — не заявляем** (решение пользователя 23.12.2026). Распознаёт
     системный сервис на устройстве, звук не уходит ни к нам, ни на сервер
     (Android 13+). По правилам Play передача другому приложению на
     устройстве может считаться «sharing», поэтому, если ревью спросит,
     заявить «Voice or sound recordings → shared, ephemeral, App
     functionality» (`VOICE_INPUT_PLAN.md` § «Почему без сетевого фолбэка»);
   - **Install Referrer** — значения передаются в Firebase как событие и
     покрываются App interactions, отдельного типа не нужно.
   - **С 27.01.0 (#536)** аналитика собирается только с согласия. После выхода
     версии всем пользователям поменять на **optional** только App interactions.
     Остальное остаётся required из-за Sentry, он работает без согласия: Crash
     logs, Diagnostics, а также Device or other IDs (`user.id` — ID установки) и
     Approximate location (`sendDefaultPii: true` → IP, по нему Sentry пишет
     город). Проверено 31.12.2026 по событиям сборок 21 и 24. App Privacy у Apple не меняется: там
     отвечают, что собирается, а не всегда ли.
2. **Content rating (IARC) — разово.** Переответить: пользователи
   обмениваются контентом и изображениями, есть взаимодействие между
   пользователями. Рейтинг может измениться.
3. **App content → Child safety standards.** Обязательна для категорий
   Social и Dating. DiBird в Play — Books & Reference (проверено
   26.12.2026), декларация не нужна. При смене категории на Social
   понадобятся CSAE-политика и точка контакта.
4. **App content → Permissions.** `RECORD_AUDIO` отдельной декларации не
   требует. Photo and Video Permissions не нужна, пока в манифесте нет
   `READ_MEDIA_*`: пикер системный.
5. **App content → Advertising ID.** Ответ — **«да», цель Analytics**.
   Рекламы нет, но разрешение `com.google.android.gms.permission.AD_ID`
   добавляет в собранный манифест Firebase Analytics
   (`play-services-measurement-api`). В `android/app/src/main/` его не видно,
   смотреть нужно итоговый манифест сборки. Ответ «нет» разойдётся со
   сборкой.
6. **App content → App access.** Указать тот же демо-аккаунт, что и для
   Apple (профиль `9386`), и проверить, что вход работает.
7. **SHA-256 из App Signing** не менялся — от него зависят App Links
   (`https://dibird.com/.well-known/assetlinks.json`).

### Сборка и отправка

8. `eas build -p android --profile production` → AAB, `versionCode`
   инкрементится удалённо.
9. `eas submit -p android --profile production`. `serviceAccountKeyPath` в
   `eas.json` закомментирован — submit спросит ключ, либо AAB грузится в
   консоль руками.
10. **Сначала Internal testing**: Pre-launch report и проверка R8 на живых
    устройствах. Если в консоли висит инсайт «Improve your app's performance
    with bitmap image optimization» — ответить «Is this useful? → No», код не
    трогаем (обоснование — `PLAY_INSIGHTS_PLAN.md`, часть 2).

### Раскатка

11. Production → release notes en и ru (§4.2, лимит **500 символов** на язык,
    консоль режет молча).
12. **Staged rollout 10–20 %**: SDK 57, R8, четыре миграции на части
    устройств — откатить раскатку дешевле, чем выпускать билд.
13. Hi-res icon и feature graphic — §5.

## 3. Порядок с OTA

`runtimeVersion.policy: "appVersion"`, поэтому OTA-канал привязан к
marketing-версии из `app.config.js`.

- **Не публиковать `npm run update:production` до того, как магазины раскатают
  новую версию.** Апдейт уедет в runtime, которого ещё нет на устройствах, а
  установленные старые версии его не получат — и это правильно: у них нет
  нативных модулей нового билда.
- Обратная сторона того же правила: **версию обязательно поднимать в каждом
  релизе с нативными изменениями**. Если оставить прежнюю, OTA прилетит на
  старый нативный билд и уронит его на первом же экране, который тянет новый
  нативный модуль.
- Версия живёт в двух местах и должна совпадать: `app.config.js` (`version`) и
  `package.json` (`version`).

### Уведомление о выпуске (бэдж на колокольчике)

Приложение само сообщает бэкенду, на каком выпуске оно работает
([hooks/useAppUpdateNotifications.ts](../hooks/useAppUpdateNotifications.ts)), а
тот в ответ кладёт уведомление в ленту — **без пуша**, только бэдж. Молчание
по умолчанию: пока в админке нет записи о выпуске, ничего не появляется, и
багфиксные OTA доезжают незаметно.

Чтобы о выпуске сказали, в админке (`myapi → App releases`) заводится запись:

- `kind` — `ota` или `build`;
- `App release revisions` — **обе строки**: `eas update` печатает отдельный
  update id на каждую платформу («Android update ID» и «iOS update ID»), и
  телефон присылает именно свой. Group id приложению не виден, его вставлять
  бесполезно. Завести только один id — значит оставить без уведомления всю
  вторую платформу. Для магазинного билда сюда идёт `nativeBuildVersion` (то,
  что видно в `getFullVersion()` в скобках), у iOS и Android он тоже свой;
- `runtime_version` — маркетинговая версия из `app.config.js`;
- `platform` — `all`, если выпуск общий;
- `notify` — снять, чтобы выпуск проехал молча;
- внутри записи — по строке `App release note` на каждый язык (`en`, `ru`):
  заголовок и текст пунктами. Лимит текста — 512 символов, ровно как у
  уведомления, куда он уезжает.

Что увидит человек:

1. **OTA скачан** — «Обновление готово», тап применяет его сразу
   (`Updates.reloadAsync`). Текст этого уведомления зашит в коде
   (`myapi/services/app_release.py`), заводить его на каждый релиз не нужно;
   уведомление появляется только если запись о выпуске уже есть — см. про
   окно ниже.
2. **OTA применён / поставился новый билд** — «что нового» теми пунктами, что
   заведены в `App release note`. Первое уведомление при этом гасится само.

Запись заводится **после** публикации — раньше неоткуда взять update id, его
печатает сам `eas update`. Для «что нового» это ничего не стоит: пока записи
нет, бэкенд отвечает 204, а приложение переспрашивает на каждом старте **в
течение недели** с первого вопроса, так что уведомление догонит и тех, кто
обновился раньше, чем написали текст. После недели молчание считается
окончательным (иначе выпуск без записи — а это большинство багфиксов —
спрашивал бы вечно).

**А вот «Обновление готово» так не догоняет, и это принятый компромисс.**
Стадия `pending` живёт только пока апдейт скачан, но не применён: ближайший
холодный старт применяет его, и переспрашивать становится не о чем. Между
`eas update` и заведением записи проходят минуты, и все, кто скачал апдейт в
это окно, получат только «что нового» — без предложения перезапуститься.
Ничего страшного с ними не случится: обновление применится само на следующем
запуске, ровно как до появления всей этой механики. Закрыть окно полностью
можно было бы, заводя выпуск до публикации (id привязывался бы к нему первым
пришедшим устройством) или публикуя через rollout, — сознательно не делаем:
цена в сложности релиза выше, чем польза от одного уведомления для части
аудитории.

На свежей установке «что нового» не показывается: сравнивать не с чем.

Уведомления живут на профиле, поэтому гостей они не касаются вовсе.

Если уведомлений нет, а выпуск заведён — смотреть логи `web` на проде по
строке `app-update:`. Там видно каждый разбор: `no release for kind=… revision=…`
(id не тот или не заведён), `has no notes yet` (нет `App release note` на
нужном языке), `is not for ios` (выпуск помечен другой платформой) и
`notified profile=…` при успехе. Молчание следов в базе не оставляет, лог —
единственный способ отличить «не завели» от «запрос не дошёл».

## 4. Тексты для магазинов (релиз 27.01.0)

Составлено 31.12.2026 для сборок iOS 25 и Android 23 (коммит `845976a`).
**В App Store 26.12.0 не выходила**: `eas submit:status` 31.12.2026 показал там
26.08.0 (22), на ревью ничего нет, 26.12.0 осталась в TestFlight. Поэтому тексты
для Apple описывают всё с 26.08.0. Что сейчас в продакшене Google Play, EAS не
показывает — смотреть в консоли; для Play в §4.2 два варианта. В следующем релизе
писать заново, а не копировать.

### 4.0. Что поменять в консолях для 27.01.0

**App Store Connect**

- Версия 27.01.0, сборка 25, What's New (§4.1, en и ru), Notes для ревью
  (§4.3 целиком). Если в консоли заведена неотправленная 26.12.0 — исправить её
  номер на 27.01.0.
- Всё, что готовилось под 26.12.0, уходит с этой версией: название, подзаголовок,
  ключевые слова, описание и promo text (`STORE_LISTINGS.md`), скриншоты (§5),
  новые ответы App Privacy и Age Rating (§1).
- **App Privacy — как заполнено 28.12**: типы данных и privacy manifest с тех пор
  прежние. Анкета
  спрашивает, что собирается, а не всегда ли. На вопрос об отслеживании
  по-прежнему «нет»: вопрос о статистике на первом экране — не ATT.
- Export compliance, IDFA — без изменений.
- Событие «Фотогод 2027»: с этой версии работает ссылка
  `https://dibird.com/users/photo/?year=2027` (§5).

**Google Play**

- Release notes — §4.2.
- **Data safety — после выхода версии всем пользователям**, не во время
  раскатки: только App interactions поменять с required на **optional**.
  Device or other IDs, Approximate location, Crash logs и Diagnostics остаются
  required из-за Sentry (§2 п.1).
- Удаление аккаунта: ссылка в Data safety прежняя, текст страницы про 30 дней
  уже на проде (проверено 31.12.2026).
- Advertising ID — по-прежнему «да, Analytics». Content rating, App access,
  Permissions — без изменений: в AAB 23 есть `AD_ID` и `RECORD_AUDIO`, нет
  `READ_MEDIA_*` и камеры. Privacy manifest в сборке iOS 25 совпадает с §1 п.1.
- Описание — та же строка про награды, необязательно.

### 4.1. Release notes, App Store (What's New)

Лимит — 4000 символов на язык. Всё с 26.08.0.

**English**

```
Achievements, Photo Year and dictation — the biggest DiBird update so far.

• Achievements for species, countries, families, photographed species and weeks in a row, counted over your whole history. The home screen shows your next goal and how much is left.
• Photo Year 2027: a rating by the number of species you have photographed, your own photo collection, and a list of species you saw but have not photographed yet. Share either with a link.
• Photos in your sightings — up to 5, from your gallery, also offline. The app can take the sighting date from the photo.
• Your photos in the species catalogue: if you allow it, your best shots from public sightings may appear on species pages under your name. It is off until you say yes.
• Dictate species: in a diary, tap "Dictate" and say the birds and their numbers. Speech is recognised on your device and works without a connection.
• Search species by Latin, English or Russian name, also in Statistics and checklists.
• Your places on a map; pick a place on the map, mark places you want to visit, merge duplicates.
• Rarities tab in the feed. Report and block from the ⋯ menu; blocked users are listed in Settings.
• New filters, clearer sorting and swipe actions in lists.
• Your account in the app: change your password or email, link Apple or Google sign-in. A deleted account can be restored within 30 days.
• Usage statistics are collected only if you agree. Change your mind in Settings → Privacy.
• Landscape mode on iPhone and iPad.

Plus faster, sturdier offline sync, button names for VoiceOver and many smaller fixes.
```

**Русский**

```
Награды, Фотогод и диктовка — самое большое обновление DiBird.

• Награды за виды, страны, семейства, сфотографированные виды и недели подряд — за всю вашу историю. На главной — следующая цель и сколько до неё осталось.
• Фотогод 2027: рейтинг по числу сфотографированных видов, ваша фотоколлекция и список видов, которые вы видели, но ещё не сняли. Рейтингом и коллекцией можно поделиться по ссылке.
• Фото в наблюдениях — до 5, из галереи, в том числе без сети. Дату наблюдения можно взять из фото.
• Ваши фото в каталоге видов: если вы разрешите, лучшие снимки из публичных наблюдений могут появиться на страницах видов с вашим именем. Пока вы не согласились, это выключено.
• Диктовка видов: в дневнике нажмите «Надиктовать» и назовите птиц и их количество. Речь распознаётся на устройстве и работает без сети.
• Поиск видов по латыни, по-русски и по-английски — в том числе в статистике и чек-листах.
• Ваши места на карте: выбирайте место на карте, отмечайте, где хотите побывать, объединяйте повторяющиеся.
• Вкладка «Редкости» в ленте. Жалоба и блокировка — в меню ⋯; заблокированные собраны в настройках.
• Новые фильтры, понятная сортировка и свайпы в списках.
• Аккаунт в приложении: смена пароля и почты, привязка входа через Apple или Google. Удалённый аккаунт можно восстановить в течение 30 дней.
• Статистика использования собирается, только если вы согласны. Передумать можно в «Настройки → Приватность».
• Горизонтальная ориентация на iPhone и iPad.

И ещё: быстрее и надёжнее офлайн-синхронизация, названия кнопок для VoiceOver, много мелких исправлений.
```

### 4.2. Release notes, Google Play

Лимит жёсткий — **500 символов на язык** вместе с переносами строк. Длина
текстов первого варианта: en — 430, ru — 428, второго: en — 442, ru — 437. При
правках пересчитать.

**Вариант 1 — если в продакшене Play уже 26.12.0.**

**English**

```
• Achievements and your next goal on the home screen
• Your photos on species pages, if you allow it
• Share the photo rating and your collection
• Sighting date taken from the photo
• Search in statistics and checklists
• Merge duplicate places
• Usage statistics only with your consent
• 30 days to restore a deleted account
• Fixed: system buttons covered the bottom of sheets, dictation doubled counts, app invites had no link
```

**Русский**

```
• Награды и следующая цель на главной
• Ваши фото на страницах видов, если разрешите
• Ссылка на фоторейтинг и свою коллекцию
• Дата наблюдения из фото
• Поиск в статистике и чек-листах
• Объединение повторяющихся мест
• Статистика использования — только с согласия
• 30 дней на восстановление удалённого аккаунта
• Исправлено: системные кнопки закрывали низ шторок, диктовка удваивала количество, приглашение уходило без ссылки
```

**Вариант 2 — если в продакшене Play ещё 26.08.0.**

**English**

```
• Achievements and your next goal
• Photo Year: rating by photographed species, your photo collection
• Up to 5 photos per sighting, also offline
• Dictate species into a diary, works offline (Android 13+)
• Search in Latin, English or Russian
• Places on a map, merging duplicates
• Rarities tab; report and block
• Password, email and linked sign-in in the app
• Usage statistics only with your consent
• Landscape mode, faster offline sync
```

**Русский**

```
• Награды и следующая цель
• Фотогод: рейтинг по снятым видам и фотоколлекция
• До 5 фото в наблюдении, и офлайн
• Диктовка видов в дневник, без сети (Android 13+)
• Поиск по латыни, русскому и английскому
• Места на карте, объединение повторов
• Вкладка «Редкости»; жалобы и блокировка
• Пароль, почта и привязка входа в приложении
• Статистика использования — только с согласия
• Горизонтальная ориентация, быстрее офлайн-синхронизация
```

Эти же тексты подходят для «что нового» в самом приложении (админка → App
releases, §3, лимит 512): `kind` = `build`, ревизии **25** (iOS) и **23**
(Android), `runtime_version` = `27.01.0`. Заводить после выхода в сторах.

### 4.3. Notes for reviewer (App Store, English)

Вставляется целиком в поле «Notes» формы App Review Information. Подставить
почту и пароль профиля `9386`. Разделы про UGC и диктовку — прямые ответы
на Guideline 1.2 и на вопрос о микрофоне, их лучше не сокращать. Лимит поля —
4000 символов, сейчас 3616: 31.12.2026 текст ужат, в прежний новое не влезало.

```
DEMO ACCOUNT
Email: <review account email> / Password: <password>
Use "Continue with email" on the welcome screen.
The species catalogue, sounds, country checklists and compare screens work without an account. An account is needed only to save personal data.

FIRST SCREEN: ANALYTICS CONSENT
The first launch asks "Help improve DiBird?". Both answers lead on and the app works the same. It covers our own usage statistics (Firebase Analytics, Expo Observe), which stay off until the user agrees. It is not an ATT request: we do not track users across other companies' apps or websites and show no ads. To change the answer: Settings > Privacy > "Usage statistics", or the side menu for guests.

NEW SINCE 26.08.0
- Photos in sightings: up to 5, from the photo library only. Photos of public sightings appear in the Community feed; others are visible to their author only.
- Photo Year: a rating by the number of species photographed, and photo collections (Home > "Photo year" card).
- Species dictation: Diaries > open a diary > "Dictate". See PERMISSIONS.
- Landscape orientation.
- Analytics consent (above).
- Achievements: side menu > "Achievements" or the "Next goal" card on Home. Visible to their owner only; they cost and unlock nothing.
- Users' photos on species pages: only with the author's permission (off by default, Settings > Privacy > "My photos in the species catalogue"), only from public sightings, only photos picked by our moderator. Withdrawing the permission removes them.
- Share links for the photo rating and photo collections.
- Merging duplicate places: place > ... menu > "Merge with another location".
- 30 days to restore a deleted account (below).

USER-GENERATED CONTENT (Guideline 1.2)
- Everyone agrees to the Terms and Privacy Policy before an account is created. The Terms set zero tolerance for objectionable content: removal and a permanent ban.
- Report: ... menu on a feed card ("Report observation"), on a user profile ("Report user"), and "Report photo" in the full-screen photo viewer, including users' photos on species pages. Reported content leaves the reporter's feed at once.
- Three reports from different users hide the content from everyone until a moderator decides.
- Block: "Block author" in the same menus. Unblock in Settings > Blocked users.
- Every report is emailed to our moderators; the Terms commit us to act within 24 hours.

PERMISSIONS
- Microphone, speech recognition: only after a tap on "Dictate" in a diary. Recognition runs on the device; audio is not stored or sent anywhere.
- Camera: not used, not requested.
- Photos: to attach to sightings and for the avatar. They are re-encoded on the device, so EXIF and GPS data are not sent, only the capture date.
- Location (optional): sightings nearby, distances, rare bird alerts.
- Notifications (optional): rare bird alerts (Settings > "Alert settings"), rating updates and achievements ("Rating notifications").

OTHER
- eBird import: Settings > "Import Data", a CSV the user exported from their own eBird account.
- Bird sounds are streamed from xeno-canto.org under Creative Commons licences, with author, source and licence shown.
- "Support the project" opens our website in the browser. The app takes no payments, and donating unlocks nothing.

ACCOUNT DELETION
Settings > "Delete account", confirmed by typing the email. The account closes at once and nobody can see it. Data is permanently erased after 30 days; until then signing in offers to restore it. Of public sightings only the anonymous species, date, country and count remain. Sign in with Apple tokens are revoked at deletion.
```

## 5. Изображения и листинги → [Notion #508](https://app.notion.com/p/43f55019342381b5b152d55023972a2b)

- **Иконка сменилась 23.12.** App Store возьмёт её из билда. В Play
  отдельно загрузить **hi-res icon 512×512**, проверить **feature graphic
  1024×500** (если на нём старый логотип — заменить). Сайт, favicon,
  соцсети.
- **Скриншоты** — стор-скриншоты с 1 августа, на них нет ничего из
  сделанного после. Нужны iPhone 6.9″, **iPad 13″**
  (`supportsTablet: true`) и телефон для Play, en и ru. Порядок (ASO,
  `GROWTH_PLAN.md` 1.4, пересмотрен 25.12):
  1. алерт о редкой птице — список редких рядом **с дистанцией** («~8 km»):
     «рядом с тобой» и есть крючок. Сам список алерта не показывает,
     поэтому лучше наложить баннер пуша при монтаже;
  2. лайфлист и статистика — главная (виды, место в рейтинге, чек-лист);
  3. вид с голосом — экран вида: фото, строка звуков, названия на
     50–70 языках. Самое наглядное отличие от конкурентов, поэтому
     поднят на третье место. Вид — **северный кардинал** (Cardinalis
     cardinalis) с каталожными фото и голосами из базы: яркий и узнаваемый
     в Северной Америке, см. исключение ниже;
  4. Фотогод — фотоколлекция;
  5. диктовка в дневнике — шторка «Dictate species» с распознанными
     строками «вид × количество», а не кнопка Dictate в углу. **СНЯТ
     (26.12.2026)** для всех устройств, en и ru, на симуляторах и эмуляторе.
     Микрофон там не стартует («audio-capture: Failed to initialize
     recognizer»), поэтому вместо речи подставлена готовая фраза: в **копии**
     проекта `start()` из `hooks/useSpeechInput.ts` сразу кладёт её в `finals`.
     Виды и числа разбирает настоящий код. Копия — на своём Metro (порт 8082),
     чтобы правка не прилетела на телефоны, подключённые к рабочему. Виды
     брать не из этого дневника и однозначные: «канадская казарка» даёт выбор
     из двух видов вместо галочки. «Добавить» не нажимать;
  6. карта мест — приближенная к югу Онтарио, где пять мест, а не
     континент с тремя точками. Зум и сдвиг делаются руками (двойные тапы
     и свайпы), во флоу это не повторяется надёжно;
  7. карточка наблюдения — своё фото крупно, вид, дата, место и карта с
     точкой (ястребиная сова, Cap Tourmente, `dibird://my/observation/357926/`
     у d1). В шапке — настоящая каталожная миниатюра совы, а не подменённая
     своя: иначе одно и то же фото на кадре дважды. Снимать так: на время
     съёмки вернуть taxon 32998 `thumb = taxon/c8/83/11073458446.jpg`, войти
     заново (карточка сутки живёт в сохранённом кэше react-query), потом
     поставить `taxon/demo/32998.jpg` обратно. Заменила офлайн-кадр (решение 25.12): список с фильтром
     «Unsynced only» выглядел как повтор кадра 1, а офлайн у eBird и Merlin
     тоже есть, так что как отдельное преимущество он слабый. Тему офлайна
     можно держать подзаголовком этого кадра.

  Кадра «фото наблюдения в просмотрщике» в сете нет: он почти чёрный
  (затемнённый фон), выпадает из ряда и повторяет Фотогод.

  Отклонены 25.12 при поиске замены офлайн-кадра: статистика и чек-лист
  (каталожные превью, по виду — снова список), рейтинг (почти пустой, а
  аватары демо-аккаунтов — кадры с реальными актёрами), достижения
  (экран — заглушка).

  **Только светлая тема, без микса** (решение 25.12). Фирменный кремовый
  фон с зелёным и волнами в тёмной теме теряется, фото птиц на светлом
  читаются естественнее, а оба стора показывают листинг на светлом фоне.
  Один тёмный кадр в ряду смотрится как кадр из другого приложения.
  Тёмную тему проверять только целым отдельным сетом в A/B (Play store
  listing experiments / App Store Product Page Optimization,
  `GROWTH_PLAN.md` фаза 0).

  **Над каждым кадром — подпись-заголовок** (решение 25.12). В выдаче
  читают именно заголовки на первых 2–3 кадрах, а голый скриншот
  объяснять себя не умеет: алерт без подписи не считывается
  совсем. Подпись — выгода, а не название экрана, коротко (до ~5 слов,
  без точки), en и ru. Прогон снимает голые кадры, подписи добавляются
  монтажом. Заголовки (их же берёт скрипт, `scripts/store-shots/captions.json`):

  | # | en | ru |
  |---|---|---|
  | 1 | Know when a rare bird is near | Узнай о редкой птице рядом |
  | 2 | Your life list at a glance | Все твои виды — на одном экране |
  | 3 | Hear every bird's voice | Голоса птиц и названия на десятках языков |
  | 4 | Your best shots of the year | Лучшие фото твоего года |
  | 5 | Say the birds, we count them | Назови птиц — посчитаем сами |
  | 6 | All your spots on one map | Все твои места на карте |
  | 7 | Every sighting: photo, place, exact spot | Каждая встреча: фото, место, точка на карте |

  **Все фото на всех кадрах — только свои** (решение 25.12), включая
  каталожные: превью видов в списках. **Исключение — кадр 3** (решение
  25.12): экран кардинала с каталожными фото как есть, с подписью автора
  на каждом. Свои фото — 15 видов из `Photos/` (в `.gitignore`),
  демо-аккаунты d1/d2 засеяны ими. Каталог подменяется только в локальной
  БД: превью этих 15 видов (`taxon/demo/*.jpg`). Поэтому на остальных
  кадрах — только эти виды; карточка наблюдения — ястребиная сова (кроме
  миниатюры вида в её шапке, см. кадр 7).

  **Сняты все шесть наборов** (25.12): iPhone 6.9″, iPad 13″ и Android,
  каждый en и ru, по 7 кадров в `store-screenshots/` (в `.gitignore`).
  **Подписи и рамки наложены — СДЕЛАНО (26.12.2026).** В сторы грузить
  `store-screenshots/<устройство>/<язык>/store/*.png`: точные размеры, без
  альфа-канала. Пересборка — `node scripts/store-shots/build.js
  [устройство] [язык] [кадр]` (headless Chrome), нужна после пересъёмки или
  правки заголовка. Папки `ready/` (кадры из Gemini) в сторы не грузить:
  нейросеть перерисовала интерфейс, тексты и карты в нём искажены, размеры не
  подходят. Из них взяты только фоны (`store-screenshots/backgrounds/`).
  Что не очевидно при пересъёмке:
  - язык RU ставится кнопкой в меню приложения, системный язык
    симулятора — английский: флоу входа ищет английские тексты, а с
    системным русским симулятор прячет кнопку «Надиктовать» (распознавание
    для ru там недоступно). Только у iPad RU в статус-баре видна дата,
    поэтому его сняли с системным русским, а кадр 5 — с английским, и
    статус-бар на нём перенесён с соседнего RU-кадра;
  - Android снимать в родном размере эмулятора, 1280×2856 (переснято 26.12):
    пропорции рамки берутся из скриншота, а файл для Play всё равно
    1080×1920. Первый набор был снят в `wm size 1080x1920`, и телефон в
    рамке походил на планшет. Статус-бар — demo mode со спрятанными `mobile`
    («3G») и `satellite` (второй значок, похожий на wifi): прятать их **до**
    `wifi show`, иначе второй значок остаётся;
  - кадр 3 на iPad: у пятого фото кардинала (`Flickr` id 417448) вместо имени
    автора почта. На время съёмки поставить ему в локальной БД
    `approved=False`, потом вернуть `True` (переснято 26.12). Дата в
    статус-баре перенесена со старого кадра, чтобы совпадала с набором.
    Почту видели и пользователи, в приложении и на сайте →
    [Notion #524](https://app.notion.com/p/44255019342381c1bc40e5818d571ee4) —
    СДЕЛАНО (29.12.2026), уедет с деплоем бэкенда: API отдаёт часть ника до `@`
    (`Flickr.public_ownername`), в базе ник прежний. Ники с `@` без домена
    («T@hir'S Photography») не меняются. Так же закрыта почта в именах
    авторов голосов с Xeno-canto (`Xeno.public_recorder`). При пересъёмке
    прятать это фото больше не нужно;
  - кадр 2 на iPad: «Птица дня» целиком в кадре, а фото у неё каталожное.
    На время съёмки в локальной БД вид в `BirdOfDayHistory` (Канада,
    сегодня) заменён на ястребиную сову, для неё есть своё фото, а
    декабрьское наблюдение совы у d1 сдвинуто на январь, иначе вместо
    «Найди сегодня» — «Знакомая птица». Потом всё возвращено (переснято 26.12).
    `simctl status_bar --time` с датой ставит неверный день недели, поэтому
    статус-бар перенесён со старого кадра;
  - дистанции «~8 km» на Android появляются, только если у Play Services
    есть фикс не старше 5 минут (`LAST_KNOWN_MAX_AGE_MS`): при точности
    Balanced GPS не включается, и `adb emu geo fix` до приложения не
    доходит. Помогает открыть Google Maps на эмуляторе на ~20 с, слать в это
    время `geo fix`, затем перезапустить приложение;
  - карта (кадр 6): двойной тап Maestro на эмуляторе чаще всего приходит
    как два одиночных, MapLibre его не видит. Работают два `adb shell input
    tap` с перекрытием через 80 мс. Первые жесты сразу после открытия карты
    теряются, пока идёт её стартовая анимация, — выждать ~8 с. Дробный зум,
    чтобы разошлись все пять точек, — второй тап удержать и потянуть вниз
    (`input motionevent DOWN/MOVE/UP`).
- **Android-планшет — СНЯТ (26.12.2026)**, en и ru по 7 кадров:
  `store-screenshots/android-tablet/<язык>/*.png`, 1440×2560. Эти же файлы
  грузить в оба слота Play, 7″ и 10″. Без рамки и заголовка намеренно: для больших
  экранов Google просит не добавлять текст, которого нет в приложении.
  Пересъёмка — на Pixel_9_Pro с `wm size 1440x2560` и `wm density 384`
  (600dp, контент на всю ширину; при 288 по бокам пустые поля). Кадр 2 — с
  density 408 и перезапуском приложения: так фото «Птицы дня» (каталожное)
  остаётся за нижним краем. После съёмки — `wm size reset`, `wm density reset`.
- **Шапки сторов — СОБРАНЫ (26.12.2026)**, en и ru: `store-screenshots/header/store/`,
  `app-store-*.png` (3840×1646, шапка страницы в iOS 27) и `google-play-*.png`
  (1024×500, feature graphic). Пересборка — `node scripts/store-shots/header.js`.
  Заголовок: «Keep every bird you meet» / «Сохрани каждую встречу с птицей»;
  кардинал для en, снегирь для ru.
  - Без телефона, логотипа и «#1»: Google не советует их в feature graphic.
    Не обещать определение птиц по фото и звуку, челленджи и бейджи — в
    приложении их нет.
  - Фоны из Gemini (`header/en.jpeg`, `ru.jpeg`). Для App Store птица
    уменьшена и сдвинута к центру (`header/*-app-store.png`, разовый монтаж):
    Apple обрезает шапку по-разному на разных устройствах и гарантирует только
    зону 1646×661 в центре (x 1097, y 493).
- **Иконка для Play — ГОТОВА (26.12.2026):** `store-screenshots/play-icon/icon-512.png`
  (512×512, RGBA), из `assets/icon.png`.
- **Картинки события App Store «Фотогод 2027» — ГОТОВЫ (26.12.2026)**, en и ru:
  `store-screenshots/photo-year/event-card-*.png` (1920×1080) и
  `event-details-*.png` (1080×1920). Пересборка —
  `python3 store-screenshots/photo-year/src/build.py`. Текста и логотипа нет
  намеренно: Apple просит их избегать, название события накладывает сам.
  Событие длится не больше 31 дня, публикуется не раньше чем за 14 дней до
  старта, проходит ревью и требует deep link:
  `https://dibird.com/users/photo/?year=2027`
  (→ [Notion #525](https://app.notion.com/p/442550193423813aafe4c59958a41c78)).
  Работает с версии приложения, где этот путь уже есть; пока она не выкачена —
  `https://dibird.com/my/`.
- **Тексты листингов (ASO) — ГОТОВЫ для en и ru (26.12.2026):** название,
  подзаголовок, ключевые слова, promo text («Фотогод 2027») и описания для
  обоих сторов — в [STORE_LISTINGS.md](STORE_LISTINGS.md). Вставить вместе с
  26.12.0. Остальные языки →
  [Notion #475](https://app.notion.com/p/40e55019342381a5a5f5c2ad65fa352e).
- **Иконка на сайте — ГОТОВА (26.12.2026)**, уедет с деплоем бэкенда: favicon,
  иконки закладок, плитки Windows, логотип в шапке и картинка для соцсетей
  (`app/web/static/web/`, имена и размеры прежние). У части файлов адрес без
  хеша (`PWA_APP_ICONS`, `META_DEFAULT_IMAGE`, `apple-touch-icon.png`), и
  у тех, кто уже был на сайте, браузер может до 30 дней показывать старые.
  Cloudflare их не кэширует. Аватары в соцсетях — вручную.

## Порядок выкатки

0. **До мержа `staging` в `master`** сохранить код, который сейчас у
   пользователей: `git branch hotfix/26.08 58e4941` и запушить. После мержа
   `master` — это 26.12.0, и без такой ветки хотфикс для 26.08.0 собирать
   будет не из чего.
1. Бэкенд: миграции `0063`/`0064`, #498, #499, #501, #503.
2. Политика и правила на прод — едут тем же деплоем (§0).
3. Анкеты в консолях (§1 п.1–4, §2 п.1–6) — можно до сборки.
4. Prebuild, гейт, сборка, TestFlight и internal testing с обоими путями
   апгрейда, затем сабмит.
5. Раскатка: Phased Release в App Store и 10–20 % в Play. В первые часы
   следить за Sentry, Observe и очередью жалоб в админке. Потом расширять.
6. Запись выпуска в админке (`App releases`, kind `build`, §3) после
   выкатки.
7. **`npm run update:production` не публиковать, пока сторы не раскатают
   26.12.0** (§3).

## После выкатки и что легко упустить

- **Хотфиксы для 26.08.0 — только с ветки `hotfix/26.08`** (от `58e4941`,
  см. «Порядок выкатки», п.0). Кто не обновится, будет получать OTA на
  runtime `26.08.0`. Такой OTA собирается только из кода, где в
  `app.config.js` стоит `version: "26.08.0"`, а после мержа `staging` в
  `master` там уже 26.12.0. `eas update --branch production` с
  `hotfix/26.08` уходит только на runtime `26.08.0` и не задевает 26.12.0,
  и наоборот. Бэкенд должен поддерживать этих пользователей, пока их
  заметная доля.
- **Минимальные ОС у SDK 57.** Пользователи на более старых iOS и Android
  обновление не получат — сколько их, видно в Firebase.
- **Квота Observe.** Free — 100k событий в месяц, платные планы — 500k, сверх
  этого — $5 за 1M (expo.dev/pricing). Что происходит при исчерпании на
  бесплатном плане, не документировано. На приложение это в любом случае не
  влияет: отправка идёт в фоне, на 429 и 5xx модуль повторяет её с
  backoff до 15 минут, остальные ошибки отбрасывает батч, локальные записи
  чистятся через 7 дней (`expo-observe/ios/DispatchUtils.swift`,
  `expo-app-metrics`). Рычаги — `sampleRate` и `ignoredMetrics` в
  `services/observe.ts`. Расход смотреть в первые дни.
- **Sentry:** sourcemaps и релиз под новую runtime.
- **Праздники:** ревью медленнее, поэтому не расширять раскатку перед тем,
  как уйти в офлайн.
- **Отзывы:** с запросом оценки в приложении отвечать на отзывы в обеих
  консолях в течение 48 часов (`GROWTH_PLAN.md` фаза 5).
