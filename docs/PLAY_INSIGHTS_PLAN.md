# Play Console: R8-оптимизация и инсайт про bitmap

## Context

На странице **Monitor and improve** в Play Console для релиза **19 (26.08.0)** появились
два инсайта в категории Memory usage:

1. *«Improve your app's memory and performance with R8 optimization»*
2. *«Improve your app's performance with bitmap image optimization»*

Диагностика проведена по фактам, а не по догадкам — распакован сам AAB релиза
`26.08.0` (`~/Downloads/application-99945f0f-….aab`):

| Факт | Источник |
|---|---|
| `~~R8{"r8-mode":"full","version":"8.12.14","min-api":24}` | маркер в `base/dex/classes.dex` |
| `androidGradlePluginVersion=8.12.0` | `BUNDLE-METADATA/com.android.tools.build.gradle/app-metadata.properties` |
| `versionName 26.08.0` | `base/manifest/AndroidManifest.xml` — тот самый релиз |
| `minifyEnabled`/`shrinkResources` = true | `app.config.js:129-142` → `android/gradle.properties` |
| `proguardFiles getDefaultProguardFile("proguard-android.txt")` | `android/app/build.gradle:121` (шаблон prebuild) |

**Причина инсайта №1**: R8 работает в full mode и шринкует, но базовый
`proguard-android.txt` содержит `-dontoptimize`. То есть код сжимается и
обфусцируется, а фаза *оптимизации* (инлайнинг, аутлайнинг, девиртуализация,
class merging) выключена. Google про этот файл пишет прямо: *«Support for
`getDefaultProguardFile("proguard-android.txt")` has been dropped, because it
includes `-dontoptimize`, which should be avoided»*
([enable-app-optimization](https://developer.android.com/topic/performance/app-optimization/enable-app-optimization)).
`-dontoptimize` — булев флаг, его нельзя отменить из `extraProguardRules`;
единственный путь — заменить базовый файл на `proguard-android-optimize.txt`.

**Причина инсайта №2**: ложное срабатывание на код зависимостей. В JS-коде
проекта ручной загрузки/декодирования картинок нет — все сетевые изображения
идут через `expo-image` (19 мест рендера, почти везде явный `cachePolicy="disk"`),
плюс прогрев дискового кэша в `services/sync/speciesImagePrefetch.ts`.
Паттерн `new URL(...).openStream()` + `BitmapFactory.decodeStream`, который ищет
детектор Play, есть только в двух местах, и оба у нас не исполняются:

- `node_modules/expo-notifications/…/builders/DownloadImage.kt` — картинка в пуше;
  бэкенд (`/Users/esculapweb/Py/dibird/app/myapi/services/push.py:20-21`) шлёт
  только `title`/`body`, так что ветка мёртвая;
- `node_modules/@maplibre/maplibre-react-native/…/utils/BitmapUtils.java:37-46` —
  `getBitmapFromURL()` вообще **без вызывающих** внутри пакета; наш
  `components/Map/MapL.tsx` использует локальный `require("assets/marker1.png")`
  (`:198-202`) и пустой `EMPTY_MAP_STYLE` без `sprite`/`glyphs` (`:32-36`).

Итог: инсайт №2 править нечего — он снимается пометкой «Not useful». Побочный
эффект части 1 при этом играет в плюс: с включённой оптимизацией R8 мёртвый
`BitmapUtils.getBitmapFromURL` имеет шанс просто выпасть из дексов.

Отдельно, вне инсайтов Play, найдена реальная дыра в кэшировании картинок:
`<img>` внутри серверного HTML рендерится через `Image` из `react-native`, минуя
`expo-image` — без disk-кэша и без офлайн-доступности. Это часть 3.

---

## Часть 1. Включить оптимизацию R8 → [Notion #470](https://app.notion.com/p/40e5501934238119a786d1cf47996f6b)

**Плагин снят 28.12.2026** при переходе на Expo SDK 58 (часть 4.3): шаблон prebuild
уже содержит `proguard-android-optimize.txt`. Ниже — как было на SDK 57.

**СДЕЛАНО (16.11.2026):** `plugins/withAndroidR8Optimization.js` подключён в
`app.config.js`. Проверено prebuild'ом в копии проекта на SDK 57 (шаблон всё ещё
`proguard-android.txt`, AGP 8.12): в `app/build.gradle` стоит
`proguard-android-optimize.txt`, в `gradle.properties` —
`android.r8.optimizedResourceShrinking=true`. §1.4 внесён в
`STORE_RELEASE_STEPS.md` (под 26.12.0 — «Чек-лист релиза», Б п.3, и §2 п.10). Осталось не кодом: smoke-прогон
preview-APK до production (§1.3).

### 1.1 Новый config-плагин `plugins/withAndroidR8Optimization.js`

Папки `android/`/`ios/` не в репозитории, `expo-build-properties@56.0.24` умеет
только `enableMinifyInReleaseBuilds` / `enableShrinkResourcesInReleaseBuilds` /
`extraProguardRules` (см. `node_modules/expo-build-properties/build/android.js`),
поэтому подмена базового proguard-файла делается своим плагином — по образцу
существующих (`plugins/withDevMenuDefaults.js`: CommonJS, `require("@expo/config-plugins")`,
развёрнутый «почему»-комментарий в шапке на английском).

Плагин делает два мода:

1. **`withAppBuildGradle`** — в `android/app/build.gradle` заменяет
   `getDefaultProguardFile("proguard-android.txt")` на
   `getDefaultProguardFile("proguard-android-optimize.txt")`.
   Обязательно: проверить `config.modResults.language === "groovy"` и
   **бросить ошибку**, если исходная строка не найдена. Молча пропустить
   замену нельзя — билд уедет в Play неоптимизированным, и мы про это не узнаем.
2. **`withGradleProperties`** — добавить (или обновить, если уже есть)
   `android.r8.optimizedResourceShrinking=true`. Для AGP 8.12/8.13 это нужно
   указывать явно; с AGP 9.0 включается автоматически вместе с `shrinkResources`.
   Модифицируется массив `config.modResults` элементами вида
   `{ type: "property", key, value }`.

В шапке файла — комментарий (на английском) о том, что `proguard-android.txt`
несёт `-dontoptimize`, что это и был триггер инсайта Play, и что `extraProguardRules`
эту проблему не решает.

### 1.2 Регистрация в `app.config.js`

Добавить `"./plugins/withAndroidR8Optimization"` в массив `plugins` рядом с
`"./plugins/withDevMenuDefaults"` (`app.config.js:~205`). Порядок относительно
`expo-build-properties` не важен — моды применяются после генерации шаблона.

### 1.3 Риск и что с ним делать

Оптимизация R8 — единственная фаза, которая ломает рефлексию. Текущий
`proguard-rules.pro` — голый шаблон (только `com.swmansion.reanimated.**` и
`com.facebook.react.turbomodule.**`), `extraProguardRules` не задан, всё остальное
держится на consumer-rules из AAR. Consumer-правила есть у react-native,
expo-modules-core, expo-updates, expo-image, expo-notifications, expo-location,
reanimated, worklets, svg, Firebase, Google Sign-In. Их **нет** у
`@maplibre/maplibre-react-native`.

Поэтому изменение нельзя отправлять в production без прогона release-сборки.
Важная деталь, которая это упрощает: в `eas.json` **ни у одного профиля нет
`gradleCommand`**, поэтому `preview` собирает тот же release buildType с minify
и shrink — то есть preview-APK является валидной поверхностью для проверки R8.

### 1.4 Документация

В `STORE_RELEASE_STEPS.md` (до переписывания под 26.12.0), §2 «Сборка и отправка», шаг 6 уже упоминает R8
(«важен из-за R8 (minify + shrink)»). Дописать туда, что с этого релиза включена
и фаза оптимизации, и что smoke-прогон preview-APK перед production обязателен.

---

## Часть 2. Инсайт про bitmap — код не трогаем

Изменений в коде не требуется. Действие в Play Console: на карточке
*«Improve your app's performance with bitmap image optimization»* нажать
**Is this useful? → No**, чтобы инсайт не висел.

Обоснование (см. Context) занести отдельным абзацем в `STORE_RELEASE_STEPS.md`
рядом с R8-заметкой — чтобы в следующий релиз не разбирать это заново.

---

## Часть 3. `<img>` из серверного HTML через `expo-image` → [Notion #479](https://app.notion.com/p/40e550193423819a9fdcfa4be159cb7e)

**СДЕЛАНО (05.11.2026):** `components/ui/HtmlImage.tsx` (`htmlRenderers`) подключён в
трёх экранах, тест `components/ui/__tests__/HtmlImage.test.tsx`. JS-only, едет OTA.

`react-native-render-html@6.3.4` рендерит `<img>` своим `IMGElement` поверх
`Image` из `react-native` — то есть мимо дискового кэша `expo-image`, которым
пользуется весь остальной проект. Такие картинки не переживают офлайн и не
прогреваются `speciesImagePrefetch`.

### 3.1 Новый `components/ui/HtmlImage.tsx`

Экспортирует кастомный рендерер и готовую запись для пропа `renderers`:

- тип `CustomBlockRenderer`, хук `useContentWidth()` — оба есть в v6.3.4
  (`react-native-render-html/lib/typescript/index.d.ts:24`, `shared-types.d.ts:715-742`);
- `<Image>` из `expo-image` с `cachePolicy="disk"` и `contentFit="contain"` —
  ровно как в `components/Taxonomy/SpeciesThumb.tsx` и остальных 18 местах;
- ширина = `useContentWidth()`, высота через `aspectRatio`: сперва из атрибутов
  `width`/`height` тега, если их нет — из `onLoad` (`source.width/height`),
  до загрузки — нейтральный фолбэк;
- пустой/отсутствующий `src` → `null`;
- `alt` пробрасывается в `accessibilityLabel`;
- экспорт `htmlRenderers: CustomTagRendererRecord = { img: HtmlImageRenderer }`.

Комментарий «почему» в шапке — на английском, по стилю `util/htmlStyles.ts`.

### 3.2 Подключение в трёх экранах

Во всех трёх местах вызов `RenderHtml` идентичен (`contentWidth` + `source` +
`baseStyle={htmlBaseStyle(Colors)}` + `tagsStyles={htmlTagsStyles(Colors)}`),
добавляется один проп `renderers={htmlRenderers}`:

- `screens/SpeciesDetailScreen.tsx:551-556`
- `screens/StaticScreen.tsx:72-77`
- `screens/TerritoryDetailScreen.tsx:245-250`

Новых утилит не заводить: `htmlBaseStyle`/`htmlTagsStyles` из `util/htmlStyles.ts`
остаются как есть (файл `.ts`, JSX в нём держать нельзя — отсюда отдельный
`.tsx` в `components/ui/`).

### 3.3 Тест

`components/ui/__tests__/HtmlImage.test.tsx` — рендер `RenderHtml` с
`renderers={htmlRenderers}` и HTML вида `<p>x</p><img src="https://…/a.jpg">`,
проверка, что картинка отрисована с `cachePolicy="disk"` и что `<img>` без `src`
не роняет рендер. Соседний `screens/__tests__/StaticScreen.test.tsx` уже
покрывает экран целиком — его трогать не нужно.

---

## Часть 4. Релиз 21 (26.12.0): edge-to-edge и AGP 9 → [Notion #527](https://app.notion.com/p/443550193423815baa03f8f730ff4c37)

Разбор 28.12.2026. На релизе **21 (26.12.0)** Play Console показала два
предупреждения. Оба — рекомендации, релиз не блокируют, в нашем коде править
нечего. Проверено по AAB 26.12.0 (`BUNDLE-METADATA/`: `proguard.map`, `r8.json`,
`app-metadata.properties`).

### 4.1 «Your app uses deprecated APIs or parameters for edge-to-edge»

Play называет `get/setStatusBarColor`, `setNavigationBarColor` и
`LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT` / `SHORT_EDGES`. Обфусцированные имена
расшифрованы по `proguard.map` (в другой сборке они будут другими):

| В отчёте Play | Что это |
|---|---|
| `L7.b.runGuarded` | React Native, `StatusBarModule.setColor`; при включённом edge-to-edge выходит раньше, не выполняется |
| `StatusBarModule.getTypedExportedConstants` | React Native, только читает цвет |
| `WindowUtilKt.enableEdgeToEdge` | React Native, сам включает edge-to-edge |
| `da.v.P` | Google Material, `MaterialDatePicker.onStart` |
| `Ob.k.h` | Google Material, `BottomSheetDialog.onCreate` через `FormSheetDialog` из react-native-screens |
| `ExpoCropImageActivity.onCreate` | expo-image-picker, обрезка аватара (`WindowCompat.enableEdgeToEdge`) |
| `n5.a.i`, `n5.a.p` | синтетические методы R8 над `WindowManager.LayoutParams` |

- На Android 15+ цвет панелей игнорируется, на старых версиях эти вызовы ещё
  нужны. Наш код использует только `<StatusBar style>` (`App.tsx:210`).
- **Библиотеки не патчим**: пришлось бы держать патчи трёх-четырёх пакетов без
  разницы для пользователя.
- Обновление уберёт предупреждение лишь частично. По исходникам из npm: в
  RN 0.88.2 нет обоих обращений из `StatusBarModule`, но
  `WindowUtilKt.enableEdgeToEdge` остаётся и в 0.89.1, а экран обрезки в
  expo-image-picker 59.0.1 устроен так же.
- В консоли можно ответить «Is this useful? → No».

### 4.2 «Upgrade your Android Gradle plugin to version 9.0 or higher»

Причина из части 1 устранена: в `r8.json` релиза `isOptimizationsEnabled: true`,
R8 в full mode. Осталась только версия AGP — 8.12.0.

- Вручную не поднимаем: версию задаёт RN 0.86
  (`react-native/gradle/libs.versions.toml`), а поддержка AGP 9
  [появилась в RN 0.87](https://reactnative.dev/blog/2026/08/11/react-native-0.87).
- Решение — переход на [Expo SDK 58](https://expo.dev/changelog/sdk-58)
  (RN 0.88; в 0.88.2 AGP 9.2.1), после выкатки 26.12.0 и разбора нативных крашей
  ([Notion #514](https://app.notion.com/p/440550193423814a9aecf697d0d7e485)).
  SDK 59 на 28.12.2026 в бете.

Что учесть при переходе:

- `patches/expo-modules-core+57.0.26.patch` и
  `patches/expo-speech-recognition+57.1.1.patch` пересмотреть. Проверка на null в
  первом взята из SDK 58; условие снятия — в `RELEASE_CHECKLIST.md` §6.
- `plugins/withAndroidR8Optimization.js` станет лишним: в шаблоне prebuild SDK 58
  уже стоит `proguard-android-optimize.txt`, а `optimizedResourceShrinking` в
  AGP 9 включается сам. Сборку плагин не сломает: нужную строку он пропускает.
- После сборки проверить `androidGradlePluginVersion` в AAB (команда — в
  «Verification») и повторить smoke-прогон из §1.3.

### 4.3 Переход на Expo SDK 58 — журнал

**Код готов (28.12.2026)**, в `staging`. Стало: Expo 58.1.5, RN 0.88.2, React 19.3.0,
AGP 9.2.1, Gradle 9.4.1, Kotlin 2.2.0, compileSdk 37 / targetSdk 36 / minSdk 24, iOS от 16.4.

- **Версия поднята до 27.01.0 сразу.** `runtimeVersion` = `appVersion`: OTA, собранный
  на SDK 58 под версией 26.12.0, ушёл бы на бинарники SDK 57 и уронил их. Пока 26.12
  жива, её OTA собирать только с `master`: там остаётся 26.12.0 на SDK 57.
- **Снято:** `plugins/withAndroidR8Optimization.js` (см. 4.2), патч
  `expo-modules-core` и `pinnedMainSession` (expo/expo#55262 вошёл в
  expo-modules-core 58.2.4), `ios.enableSceneSupport` (на 58 ничего не делает),
  исключение Reanimated в `expo.install.exclude`. `enableShrinkResourcesInReleaseBuilds`
  оставлен: в шаблоне он выключен.
- **Патч `expo-speech-recognition`** пересобран под 58.2.0, изменения те же.
- **Firebase на iOS.** Плагин `@react-native-firebase/app` 24.1.1 не находит место
  вставки в новом `AppDelegate.swift` и только предупреждает, а без
  `FirebaseApp.configure()` аналитика не работает. Вызов вставляет
  `plugins/withFirebaseConfigure.js`; если место вставки пропадёт, prebuild упадёт.
  Предупреждение самого RNFirebase при prebuild ожидаемо. Плагин снять с RNFirebase
  v27: она требует `useFrameworks: "dynamic"` для всех подов и Kotlin 2.4+, поэтому
  сюда не вошла.
- **`expo-location`** в `app.config.js` получил `locationFullAccuracyPermission: false`:
  иначе плагин кладёт в Info.plist шаблонный `NSLocationTemporaryUsageDescriptionDictionary`.
- **Jest:** резолвер Reanimated и мок одного модуля gesture-handler, причины — в
  комментариях `jest.config.js` и `jest.setup.js`.

Проверено локально: AGP и R8 full mode по содержимому release-APK, 15 холодных стартов
release-APK без крашей, запуск release-сборки iOS в симуляторе, AndroidManifest после
prebuild совпадает с SDK 57.

**e2e iOS: 25 из 28 за первый полный прогон, 28 из 28 после исправлений (29.12.2026).**

- `deeplink-active-session` — разовый сбой, повтор зелёный.
- `account-emails` — не от SDK 58: на сборке SDK 57 падает там же. Тост «Confirmation
  email sent…» 4 с закрывает строку «Remove» в открытом меню и забирает тап; флоу
  теперь ждёт, пока тост исчезнет (29.12.2026).
- `list-sort-persist` → [Notion #530](https://app.notion.com/p/4455501934238119bd22e1bbb522141a) — СДЕЛАНО (29.12.2026), ошибка доступности в приложении. При повторном
  открытии `UniversalBottomSheet` подложка («Bottom sheet backdrop») пропадала из дерева
  доступности: тап по ней работал, но VoiceOver и Maestro её не видели.
  - **Причина.** Если `accessibilityViewIsModal` не задан, UIKit угадывает его сам:
    полупрозрачная вьюха во весь экран считается затемнением, то есть модальной. Ответ
    он запоминает на самой UIView (associated object `AXViewIsProbablyDimmingView`), а
    Fabric эти UIView переиспользует. На втором открытии бывшая подложка становилась
    контейнером шторки, оставалась «модальной» и скрывала соседа — новую подложку.
    Проверено в lldb: указатели меняются местами, сброс запомненного значения сразу
    возвращает подложку в дерево.
  - **Исправление.** `patches/@gorhom+bottom-sheet+5.2.14.patch`: подложке явно задан
    `accessibilityViewIsModal`. Тогда при переиспользовании вьюхи RN сам пишет `NO`, и
    UIKit не угадывает. Снаружи проп не передать: `BottomSheetBackdrop` его не
    пробрасывает. При обновлении gorhom патч пересобрать; `npx patch-package
    @gorhom/bottom-sheet` 29.12.2026 падал на своём `npm install`, патч собран через
    `npm pack` и `git diff`.
  - Почему на SDK 57 не проявлялось, не проверено; вероятно, другой порядок
    переиспользования вьюх.

**e2e Android: 37 из 37** за один прогон (эмулятор, Debug-сборка, `--reset`), нативных
крашей нет.

**Сборки EAS 27.01.0 (29.12.2026)**, коммит `13a9b6f`: Android preview (APK, versionCode 21),
в APK `androidGradlePluginVersion=9.2.1`; iOS production, сборка 24, отправлена в TestFlight.
Preview для iOS не собран: в EAS нет подписи для `com.dibird.app.preview`, создать её можно
только интерактивно, со входом в Apple.

Android production — AAB, versionCode 22, тот же коммит: `androidGradlePluginVersion=9.2.1`,
R8 в full mode (`isOptimizationsEnabled: true`, `isProGuardCompatibilityModeEnabled: false`).

- **iPhone, сборка 24: проверено пользователем**, вход через Google и Apple работает.
  События в Sentry приходят с обеих платформ.
- **Android preview: вход через Google не работает, и это не от SDK 58.** `DEVELOPER_ERROR`
  (REACT-NATIVE-1H): APK подписан ключом EAS (SHA-1 `AB:21:…:0E:06`), а в Firebase
  зарегистрирован другой отпечаток. Поэтому вход проверяем на сборке из internal testing,
  её подписывает Play.

- **Android, сборка 22 из internal testing: проверено пользователем**, вход через Google
  работает.

СДЕЛАНО (29.12.2026).

**Найдено на той же проверке: системная панель Android с тремя кнопками перекрывала низ
шторок и вкладок** → [Notion #531](https://app.notion.com/p/4455501934238190a1a1c015641b90d6).
СДЕЛАНО (29.12.2026), в сборки 22 и 24 не вошло. Приложение рисуется
под панелью (edge-to-edge), её высота 48dp, а отступ снизу был меньше: в
`UniversalBottomSheet` (все меню и подтверждения) и `ReportCommentSheet` — 24, в
`AuthGateSheet` и `VoiceChecklistSheet` — 32, в `Tabs` — `insets.bottom - 8`, подписи
вкладок срезались. Нажатие на край «Отмены» сворачивало приложение. Теперь отступ не меньше
`insets.bottom`; вычитание 8 в `Tabs` оставлено только для iOS. Ошибка не от SDK 58: эти
отступы те же в 26.12.0. На эмуляторе с жестами её не видно; включить три кнопки:
`adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton`.
С ними e2e не гонять: `common/bootstrap.yaml` принимает системную кнопку «Back» за кнопку
приложения.

---

## Verification

```bash
npm run check     # tsc --noEmit + eslint
npm test          # jest
```

Проверка того, что prebuild реально применил плагин (локальная папка `android/`
сейчас протухшая, от 28 июля, ещё на compileSdk 35 — её нужно пересоздать):

```bash
npx expo prebuild --clean -p android
grep -n "proguard-android" android/app/build.gradle          # ждём -optimize.txt
grep -n "optimizedResourceShrinking" android/gradle.properties
```

Проверка самой сборки (обязательна до production — часть 1.3):

```bash
eas build -p android --profile preview      # release buildType, minify+shrink+optimize
```

На установленном preview-APK:

1. `npm run e2e:android` — батч Maestro (состав и ограничения — `RELEASE_CHECKLIST.md` §1).
   Флоу гоняются на боевой сборке, поэтому падение R8-оптимизации всплывёт как
   краш/пустой экран, а не как тихая деградация.
2. Руками добить то, чего нет в e2e и что сильнее всего завязано на рефлексию:
   карта MapLibre (нет consumer-rules), Google Sign-In, приход пуша,
   Firebase Analytics, миграции Drizzle/expo-sqlite при первом запуске.
3. Убедиться, что событие ошибки долетает в Sentry.

Проверка результата на артефакте (тот же приём, что дал диагностику):

```bash
unzip -p <новый>.aab 'BUNDLE-METADATA/com.android.tools.build.gradle/app-metadata.properties'
unzip -o -q <новый>.aab 'base/dex/classes.dex' -d /tmp/r8 && \
  strings -a /tmp/r8/base/dex/classes.dex | grep -o '~~R8{[^}]*}'
```

Ожидаем `r8-mode: full` (как и было) и заметно меньший размер дексов относительно
`26.08.0`. Окончательный вердикт по инсайту — только после того, как Play
обработает следующий релиз на Internal testing.

Часть 3 проверяется на любом экране со статикой (`StaticScreen`) при условии, что
серверный HTML содержит `<img>`: картинка должна отрисоваться и остаться видимой
после перевода устройства в авиарежим и возврата на экран (disk-кэш `expo-image`).

---

## Что осталось за рамками (найдено попутно, молча не правлю)

1. → [Notion #470](https://app.notion.com/p/40e5501934238119a786d1cf47996f6b) **Sentry не заливает proguard-mapping.** `app.config.js:168-175` передаёт
   `@sentry/react-native/expo` без `experimental_android.enableAndroidGradlePlugin`,
   поэтому применяется только legacy `sentry.gradle` (JS-сорсмапы). Нативные
   Android-стектрейсы в Sentry обфусцированы — и после включения оптимизации
   R8 станут ещё менее читаемыми.
   **СДЕЛАНО (16.11.2026):** `experimental_android.enableAndroidGradlePlugin`
   с `autoUploadProguardMapping`; выгрузка нативных символов выключена (вне
   задачи и шла бы на каждую dev-сборку). `SENTRY_AUTH_TOKEN` есть во всех
   трёх EAS-окружениях. **Загрузка проверена (26.12.2026)** по логу
   preview-сборки от 22.12 (26.11.0, `c5ba0a7`): задача
   `uploadSentryProguardMappingsRelease` загрузила один mapping, его UUID
   совпадает с `io.sentry.ProguardUuids` в `assets/sentry-debug-meta.properties`
   внутри APK. Читаемый стектрейс в самом Sentry ещё не видели: событий с
   Android-сборки 26.11.0 там нет, это часть smoke-прогона (§1.3).
2. `components/Diary/DiaryCard.tsx:97` — `expo-image` без явного
   `cachePolicy="disk"` (дефолт совпадает, но выбивается из стиля остальных 18 мест).
   **Не делаем (решение пользователя, 26.12.2026):** `disk` и так значение по
   умолчанию, на работу это не влияет. По той же причине не трогаем
   `components/Observation/ObservationPhotos.tsx` и `screens/PhotoCollectionScreen.tsx`,
   где его тоже нет.
3. → [Notion #471](https://app.notion.com/p/40e55019342381709687d598fb874058) `components/Profile/Avatar.tsx:117-121` — `manipulateAsync(uri, [], { compress: 0.8 })`
   с пустым списком операций поверх уже сжатого picker'ом (`quality: 0.8`) файла:
   двойное JPEG-пережатие без ресайза, на сервер уходит полноразмерное фото.
   **СДЕЛАНО (05.11.2026):** picker `quality: 1`, одно сжатие после ресайза
   короткой стороны до 512 px (`avatarResize`, только вниз).
4. → [Notion #471](https://app.notion.com/p/40e55019342381709687d598fb874058) `components/Profile/Avatar.tsx:126` — файлы `pending-avatar-*.jpg` в
   `documentDirectory` не удаляются после успешного синка (`services/sync/avatarSync.ts`).
   **СДЕЛАНО (05.11.2026):** файл удаляется после `resolvePendingAvatar` (при ошибке
   остаётся для повтора); `sweepOrphanAvatarFiles` подчищает старые сироты (старше часа
   и без строки в очереди).
