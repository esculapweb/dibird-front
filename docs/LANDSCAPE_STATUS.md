# Горизонтальная ориентация: проверка экранов

Портретную блокировку сняли в миграции на SDK 57 (`orientation: "default"`,
коммит fff7084) → [Notion #494](https://app.notion.com/p/41a550193423811b9d47e028d6966c3b),
пункт «ручная проверка поворота экрана». Тот же коммит уже поправил ландшафт
у карт (`MapL`, `MapSheetLayout`), `ModalWrapper` (боковые safe-area),
`CommunityDetailScreen`, `OnboardingScreen` и прокрутку у `Error`/`CheckEmail`/
`ConfirmEmail`. Здесь — журнал полной проверки, которая шла после.

## Метод

1. **Статический проход** по `screens/` и `components/`: `Dimensions.get`
   (размер, снятый один раз), RN `<Modal>` без `supportedOrientations`,
   `insets.left/right`, фиксированные высоты, `snapPoints`.
2. **Съёмка в Maestro**: `.maestro/scratch/landscape-sweep.yaml` (scratch, в
   git не попадает) открывает экран **в портрете**, поворачивает в
   `LANDSCAPE_LEFT`, снимает скриншот, возвращает портрет. Поворот уже
   смонтированного экрана, а не холодный старт в ландшафте, — именно он ловит
   размеры, снятые один раз. Экраны с диплинком открываются ссылкой, остальные
   — тапами. Все шаги навигации `optional`: промах одного не роняет прогон.
   Запуск: `bash .maestro/run.sh ios .maestro/scratch/landscape-sweep.yaml`
   (`scratch.sh` всегда запускает Android). Один прогон — около 8 минут, 42 экрана.
3. Скриншоты просматриваются глазами. Проверки через `assertVisible` тут не
   годятся: в ландшафте ломается вёрстка, а не наличие элементов.

Флоу ссылается на записи iOS-аккаунта: место 19181, дневник 16304,
наблюдение 357587 (с ним в дневнике ещё 357588), заведены через API
17.12.2026. `--reset` их сотрёт — тогда завести заново и поправить `env` в шапке флоу.

## Итог статического прохода

- `Dimensions.get` — только `BackgroundScene2` (обновляется через
  `onLayout`, ок) и комментарий в `CommunityDetailScreen`.
- RN `<Modal>` — `ModalWrapper` и `PhotoViewerModal`, обе без
  `supportedOrientations`: на iOS такая модалка открывается только в портрете.
- `insets.left/right` учитывают только карты и `ModalWrapper`. На телефоне
  это почти не проявилось: контент экранов ограничен колонкой ~720pt по
  центру, и боковой вырез до него не достаёт.

## iOS, iPhone 18 Pro — 17.12.2026

Без замечаний: Main, Profile, Settings и все его подэкраны (Alert settings,
Emails, Linked accounts, Blocked users, Import, About), Privacy, Places /
Observations / Diaries (списки), Place / Observation / Diary / Community detail,
Rating, Taxonomy, Territory list / detail, Order list, Change password,
Notifications, Community, Species compare, drawer, редакторы Observation /
Diary / Place, модалка выбора вида.

- [x] RN `<Modal>` без `supportedOrientations` → добавлено
  `MODAL_SUPPORTED_ORIENTATIONS` (`constants/modalOrientations.ts`) в
  `ModalWrapper` и `PhotoViewerModal`. СДЕЛАНО (2026-12-17)
- [x] Фото-просмотрщик после поворота останавливался между двумя фото:
  страницы перерисовываются под новую ширину, а `contentOffset` остаётся
  `index × старая ширина`; счётчик и подпись при этом показывают другое фото.
  Фикс — `scrollToOffset` на текущую страницу при смене ширины, регрессионный
  тест в `PhotoViewerModal.test.tsx`. Проверено на симуляторе в обе стороны.
  СДЕЛАНО (2026-12-17)
- [x] Мало места по вертикали. Stat, Checklist, UserStat, RatingsCompare,
  TerritoryCompare: шапка + чипы фильтров + переключатель вкладок + нижняя
  панель `Tabs` оставляют под список полосу ~1,5 строки. SpeciesDetail: шапка,
  галерея и нижние вкладки занимают экран целиком, содержимое вкладки — только
  после прокрутки. Варианты: компактная нижняя панель в ландшафте (без
  счётчиков / подписей), сворачивание чипов и галереи при прокрутке. Нужно
  дизайн-решение. Сюда же перенесён пункт из #496 «RatingsCompare: индикатор
  загрузки наполовину под нижней панелью»: при повторной съёмке это оказалась
  иконка пустого состояния («Nothing found»), а не индикатор, и после
  прокрутки она видна целиком вместе с «Reset filters» — первым кадром видна
  половина только потому, что под список остаётся полоска в одну строку.

  Решение (выбрано 17.12.2026), всё только при высоте окна < 500pt
  (`hooks/useIsCompactHeight.ts`: телефон на боку; iPad в любой ориентации
  выше и остаётся с обычной раскладкой):
  - `Tabs`: иконка, подпись и счётчик в одну строку, меньше отступ снизу —
    панель ~87pt → ~50pt. Действует на все экраны с `Tabs`, включая
    SpeciesDetail и TerritoryCompare.
  - `ListScreen`: чипы фильтров и `topEl` в одной строке
    (`list-controls-row`), и эта строка уходит в шапку списка — уезжает при
    прокрутке. Пока грузится первая страница и при своём теле (`renderContent`,
    карта) строка остаётся закреплённой, чтобы не прыгать.
  - `StatScreen` (Stat, Checklist): переключатель вида в ландшафте передаётся
    как `topEl`, а не `listHeader`, — чтобы встать в строку с чипами.
  - SpeciesDetail: фото галереи 100×100 вместо 150×150.
  Итог на iPhone 18 Pro: Stat — 3 карточки вместо 1,5 (после прокрутки 3,5),
  UserStat — 2,5, на SpeciesDetail карточки вкладки видны без прокрутки. На
  Pixel 9 Pro то же. Портрет не изменился. Тесты: `useIsCompactHeight.test.ts`,
  `Tabs.test.tsx`, `ListScreen.test.tsx`, `StatScreen.test.tsx`,
  `SpeciesDetailScreen.test.tsx`. СДЕЛАНО (2026-12-17)
- [x] FAB (`ListScreen` `fab`, `SpeciesDetailScreen` `add-observation-fab`):
  `right: 20` без `insets.right`, в ландшафте кнопка стоит внутри боковой
  safe-area (~20pt от края при вырезе 62pt). Остров не перекрывает — он по
  центру по вертикали, — но кнопка у скруглённого угла экрана. Фикс —
  `20 + insets.right`, тесты в `ListScreen.test.tsx` и
  `SpeciesDetailScreen.test.tsx`; на симуляторе кнопка в ~82pt от края.
  СДЕЛАНО (2026-12-17)

Не проверено в этом проходе (досмотрено вручную позже):

- [x] Activity (на пустом аккаунте нет карточки sparkline), Contact (пункт
  называется «Write to Us», а не «Contact»), TaxonGroup detail (неверный слаг
  `family/anatidae/` — «Not found»), Achievements, SpeciesCompare с двумя
  видами. Проверено вручную. СДЕЛАНО (2026-12-17)
- [x] Гостевые экраны: Welcome, Login, Signup, Forgot / Reset password, Check
  email, Confirm email, Onboarding — нужен отдельный прогон без сессии. Проверено вручную.
  СДЕЛАНО (2026-12-17)
- [x] Клавиатура в ландшафте (редакторы, логин, поиск) и bottom-sheet фильтров
  и сортировки. Проверено вручную. СДЕЛАНО (2026-12-17)
- [x] iPad. Android (Pixel 9 Pro) — только низ контента, см. ниже.
  Остальное проверено вручную. СДЕЛАНО (2026-12-17)

## Низ контента — iOS и Android, 17.12.2026

Жалоба: на Android в ландшафте у формы профиля при прокрутке до упора низ
обрезан. Скретч `.maestro/scratch/landscape-bottom.yaml` (теги ios + android)
поворачивает в ландшафт, открывает 30 экранов, на каждом листает до упора и
снимает скриншот; свои записи заводит сам (`landscape/own-records.js`), так что
идёт на любом аккаунте. Запуск — `bash .maestro/run.sh ios|android
.maestro/scratch/landscape-bottom.yaml`, около 10 минут на платформу.

Две причины:

1. **Нижняя safe-area не учитывалась.** Экраны рисуются под полоской «домой»
   (iOS) и edge-to-edge панелью навигации (Android), а конец прокрутки ничем
   от них не отодвинут — последний элемент вставал под них. До правки так было
   на Profile, ChangePassword, Emails, LinkedAccounts, ObservationEditor,
   DiaryEditor, ObservationDetail, на списках (на Android последняя карточка
   списка стран — под полоской жестов).
2. **Android: padding в `style` у ScrollView.** `Layout` клал `style` экрана
   (у `FormWrapper` — `paddingTop: 24`) на сам ScrollView. Android сдвигает
   содержимое на этот отступ, но в длину прокрутки его не засчитывает — нижние
   24dp не прокручивались никогда, с отступом снизу или без. Видно было по
   замеру: контейнер 326,67dp, контент 518,33, offset в конце 191,67.

- [x] `Layout`: в вариантах `withScroll`/`withKeyboard` в конце контента
  спейсер высотой `insets.bottom` (не нужен, если есть `bottom` — он сам стоит
  над инсетом); `style` переехал в `contentContainerStyle`. Все вызовы `Layout`
  с прокруткой передают в `style` только padding — проверено. Тесты в
  `Layout.test.tsx`. СДЕЛАНО (2026-12-17)
- [x] Списки: `ItemsList` получил проп `bottomInset` (по умолчанию выкл. — над
  нижней панелью вкладок он не нужен). Включён в `ListScreen` (если нет
  `bottomEl`), Notifications, TerritoryList, Taxonomy и TaxonGroupDetail (через
  `TaxonChildrenList`). Отдельно — `TaxonDescendantsList`, BlockedUsers.
  Тесты в `ItemsList.test.tsx`. СДЕЛАНО (2026-12-17)
- [x] `ModalWrapper` (`SelectListModal`): нижний край в `edges` SafeAreaView.
  `StaticScreen`: свой `insets.bottom` убран — теперь его даёт `Layout`.
  СДЕЛАНО (2026-12-17)
- [x] Повторная съёмка после правок, iOS (iPhone 18 Pro) и Android (Pixel 9
  Pro): на всех 30 экранах последний элемент выше полоски «домой» / жестов,
  форма профиля на Android видна целиком. Шторка (drawer) проверена отдельно
  на обеих платформах — «Logout» виден. СДЕЛАНО (2026-12-17)
