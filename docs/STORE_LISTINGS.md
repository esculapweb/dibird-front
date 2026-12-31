# Тексты листингов App Store и Google Play → [Notion #475](https://app.notion.com/p/40e55019342381a5a5f5c2ad65fa352e)

> Живой документ. Создан 2026-12-26. Статус задачи — в Notion, здесь — тексты
> и «почему».

**en и ru — СДЕЛАНО (26.12.2026)**, готовы к вставке в консоли вместе с
26.12.0. de/es/pt/fr — открыто: вместе с локализацией
приложения → [Notion #467](https://app.notion.com/p/40d5501934238101976fcab2c2ddee31).
Release notes и заметка ревьюеру — в [STORE_RELEASE_STEPS.md](STORE_RELEASE_STEPS.md)
§4, изображения — там же, §5.

## Что решено и почему

- **Запросы** — из `GROWTH_PLAN.md` 1.4, где конкуренты слабы: *bird life
  list, birding log, rare bird alerts, bird checklist*. Объёмы запросов не
  измерялись: платных ASO-инструментов нет, выбор экспертный. Через месяц
  смотреть App Store Connect → Analytics → Sources и Play Console → Store
  performance.
- **«Определитель птиц» / *bird identifier* не используем**, хотя он был в
  `GROWTH_PLAN.md`: определения по фото и звуку в приложении нет. Это плохие
  отзывы и повод для отказа по точности метаданных.
- **Первая строка описания — алерт о редкой птице**, как и первый скриншот
  (`GROWTH_PLAN.md` 2.2).
- **App Store ищет по названию, подзаголовку и ключевым словам, но не по
  описанию.** Поэтому слова в этих трёх полях не повторяются. **Google Play
  ищет и по описанию**, поэтому запросы стоят в тексте.
- **Чужие марки** (eBird, Merlin) в ключевые слова не ставить: Apple это
  запрещает. В описании eBird назван один раз, по делу — импорт выгрузки, —
  с оговоркой, что мы не связаны.
- **В текстах для Play нет Face ID и Touch ID**, в текстах для App Store нет
  Android.
- **Обращение в ru — на «ты»**, как в прежнем описании и в заголовках
  скриншотов.
- **Исправлено в прежних текстах.** «Твои места видишь только ты» — неверно:
  точное место можно открыть всем. Плюс опечатки: «to your data private no a
  shared device», «смеквадрате». В Play название было просто «DiBird», без
  единого поискового слова.

## App Store

Поля и лимиты: название 30, подзаголовок 30, ключевые слова 100, promo text
170, описание 4000. Promo text меняется без ревью, остальное — только с новой
версией.

### App Store, en

**Name** (прежнее)

```
DiBird – Bird Watching Journal
```

**Subtitle** (было «Log Sightings, Explore & Rank»)

```
Life List & Rare Bird Alerts
```

**Keywords**

```
birding,log,checklist,tracker,diary,species,sightings,birdwatching,birder,offline,songs,photo,nature
```

**Promotional text**

```
Photo Year 2027 runs January 1 to December 31: photograph as many species as you can, build your collection and climb the rating. Every new species counts.
```

**Description**

```
Know when a rare bird turns up near you, and keep every bird you meet in one life list.

DiBird is a bird watching journal for your sightings, field diaries and photos. Log birds even without a signal, and explore a catalogue of more than 11,000 species.

RARE BIRD ALERTS
Set your location and a radius, and get a notification when someone reports a rarity nearby. Choose the hours and the daily limit, or hear only about species you have not seen yet.

YOUR LIFE LIST AT A GLANCE
Species, sightings, diaries and your place in the rating on one screen. Filter by country, place and date. Open the checklist of any country to see what you have found and what is still waiting.

A FIELD DIARY THAT KEEPS UP WITH YOU
Group sightings into diaries with a date, a place and notes. Hands busy? Tap Dictate and say the birds and their numbers: speech is recognised on your device. No signal? Everything is saved and syncs when you are back online.

PHOTO YEAR
Add up to 5 photos to a sighting and build your own photo collection. Photo Year ranks birders by the number of species they have photographed during the year and shows which birds you have seen but not photographed yet.

11,000+ SPECIES
Photos, songs and calls, measurements, conservation status, countries, and names in dozens of languages. Search in Latin, English or Russian. You can browse the catalogue without an account.

YOUR PLACES ON A MAP
Save your birding spots, see the statistics of each one, and mark the places you want to visit.

COMMUNITY
Follow recent sightings, check the rating in your country, and compare your list with another birder: shared species and unique finds.

PRIVACY IS YOUR CHOICE
Keep your profile, diaries or sightings to yourself, or share them. For each sighting you decide whether others see the exact spot or only an approximate area with a shifted centre. You can lock the app with Face ID or Touch ID.

ALSO INSIDE
• Achievements, and a next goal that is always within reach
• Import your sightings from an eBird data export (CSV)
• Export all your data at any time
• Bird of the day for your country
• Compare two species or two countries
• Light and dark themes, portrait and landscape, iPhone and iPad
• English and Russian

DiBird is free, with no ads and no subscription.

DiBird is not affiliated with eBird or the Cornell Lab of Ornithology.
```

### App Store, ru

**Название** (было «DiBird — Дневник бёрдвотчера»)

```
DiBird: наблюдение за птицами
```

**Подзаголовок** (было «Наблюдения, списки, рейтинг»)

```
Список видов и редкие птицы
```

**Ключевые слова**

```
дневник,бердвотчинг,бёрдинг,орнитология,чеклист,голоса,птиц,птица,фото,справочник,природа,лайфлист
```

**Промотекст**

```
Фотогод 2027 — с 1 января по 31 декабря: снимай как можно больше видов, собирай свою фотоколлекцию и поднимайся в рейтинге. Засчитывается каждый новый вид.
```

**Описание**

```
Узнавай, когда рядом появилась редкая птица, и храни все свои встречи в одном списке.

DiBird — дневник наблюдений за птицами: встречи, полевые записи и фото. Записывать можно и без сети, а внутри — каталог более чем из 11 000 видов.

АЛЕРТЫ О РЕДКИХ ПТИЦАХ
Укажи своё место и радиус — и получишь уведомление, когда кто-то встретит редкость поблизости. Можно выбрать часы и лимит в сутки или узнавать только о видах, которых у тебя ещё нет.

ВСЕ ТВОИ ВИДЫ НА ОДНОМ ЭКРАНЕ
Виды, наблюдения, дневники и место в рейтинге. Фильтры по стране, месту и датам. Открой чек-лист любой страны и посмотри, кого уже видел, а кто ещё ждёт.

ПОЛЕВОЙ ДНЕВНИК, КОТОРЫЙ УСПЕВАЕТ ЗА ТОБОЙ
Собирай наблюдения в дневники с датой, местом и заметками. Руки заняты? Нажми «Надиктовать» и назови птиц и их количество: речь распознаётся на устройстве. Нет сети? Всё сохранится и синхронизируется, когда она появится.

ФОТОГОД
Добавляй до 5 фото к наблюдению и собирай свою фотоколлекцию. Фотогод — это рейтинг по числу видов, снятых за год. Здесь же видно, каких птиц ты уже видел, но ещё не сфотографировал.

БОЛЕЕ 11 000 ВИДОВ
Фото, голоса, размеры, охранный статус, страны и названия на десятках языков. Поиск по-русски, по-английски и по латыни. Каталог открыт без регистрации.

ТВОИ МЕСТА НА КАРТЕ
Сохраняй точки для наблюдений, смотри статистику по каждой и отмечай места, где хочешь побывать.

СООБЩЕСТВО
Следи за свежими наблюдениями, смотри рейтинг по своей стране и сравнивай список с другим бёрдером: общие виды и уникальные находки.

ПРИВАТНОСТЬ — НА ТВОЙ ВЫБОР
Профиль, дневники и наблюдения можно скрыть или открыть всем. Для каждого наблюдения ты решаешь, увидят ли другие точное место или только примерную область со смещённым центром. Приложение можно закрыть на Face ID или Touch ID.

А ЕЩЁ
• Награды и ближайшая цель на главном экране
• Импорт наблюдений из выгрузки eBird (CSV)
• Экспорт всех своих данных в любой момент
• Птица дня для твоей страны
• Сравнение двух видов или двух стран
• Светлая и тёмная темы, вертикальная и горизонтальная ориентация, iPhone и iPad
• Русский и английский языки

DiBird бесплатен: без рекламы и подписки.

DiBird не связан с eBird и Корнеллской орнитологической лабораторией.
```

## Google Play

Поля и лимиты: название 30, краткое описание 80, полное описание 4000.

### Google Play, en

**App name** (было «DiBird»)

```
DiBird: Bird Watching Journal
```

**Short description**

```
Bird life list, birding log and rare bird alerts. Log sightings offline.
```

**Full description**

```
Know when a rare bird turns up near you, and keep every bird you meet in one bird life list.

DiBird is a bird watching journal and birding log for your sightings, field diaries and photos. Log birds even without a signal, and explore a catalogue of more than 11,000 species.

RARE BIRD ALERTS
Set your location and a radius, and get a notification when someone reports a rarity nearby. Choose the hours and the daily limit, or hear only about species you have not seen yet.

YOUR LIFE LIST AT A GLANCE
Species, sightings, diaries and your place in the rating on one screen. Filter by country, place and date. Open the bird checklist of any country to see what you have found and what is still waiting.

A FIELD DIARY THAT KEEPS UP WITH YOU
Group sightings into diaries with a date, a place and notes. Hands busy? Tap Dictate and say the birds and their numbers: speech is recognised on your device (Android 13 and later). No signal? Everything is saved and syncs when you are back online.

PHOTO YEAR
Add up to 5 photos to a sighting and build your own photo collection. Photo Year ranks birders by the number of species they have photographed during the year and shows which birds you have seen but not photographed yet.

11,000+ SPECIES
Photos, bird songs and calls, measurements, conservation status, countries, and names in dozens of languages. Search in Latin, English or Russian. You can browse the catalogue without an account.

YOUR PLACES ON A MAP
Save your birding spots, see the statistics of each one, and mark the places you want to visit.

COMMUNITY
Follow recent sightings, check the rating in your country, and compare your list with another birder: shared species and unique finds.

PRIVACY IS YOUR CHOICE
Keep your profile, diaries or sightings to yourself, or share them. For each sighting you decide whether others see the exact spot or only an approximate area with a shifted centre. You can lock the app with your fingerprint or face.

ALSO INSIDE
• Achievements, and a next goal that is always within reach
• Import your sightings from an eBird data export (CSV)
• Export all your data at any time
• Bird of the day for your country
• Compare two species or two countries
• Light and dark themes, portrait and landscape, phones and tablets
• English and Russian

DiBird is free, with no ads and no subscription.

DiBird is not affiliated with eBird or the Cornell Lab of Ornithology.
```

### Google Play, ru

**Название** (было «DiBird»)

```
DiBird: наблюдение за птицами
```

**Краткое описание**

```
Дневник наблюдений за птицами, список видов и алерты о редкостях. Без сети тоже.
```

**Полное описание**

```
Узнавай, когда рядом появилась редкая птица, и храни все свои встречи в одном списке.

DiBird — дневник наблюдений за птицами для бёрдвотчеров: встречи, полевые записи и фото. Записывать можно и без сети, а внутри — каталог более чем из 11 000 видов птиц.

АЛЕРТЫ О РЕДКИХ ПТИЦАХ
Укажи своё место и радиус — и получишь уведомление, когда кто-то встретит редкость поблизости. Можно выбрать часы и лимит в сутки или узнавать только о видах, которых у тебя ещё нет.

ВСЕ ТВОИ ВИДЫ НА ОДНОМ ЭКРАНЕ
Виды, наблюдения, дневники и место в рейтинге. Фильтры по стране, месту и датам. Открой чек-лист птиц любой страны и посмотри, кого уже видел, а кто ещё ждёт.

ПОЛЕВОЙ ДНЕВНИК, КОТОРЫЙ УСПЕВАЕТ ЗА ТОБОЙ
Собирай наблюдения в дневники с датой, местом и заметками. Руки заняты? Нажми «Надиктовать» и назови птиц и их количество: речь распознаётся на устройстве (Android 13 и новее). Нет сети? Всё сохранится и синхронизируется, когда она появится.

ФОТОГОД
Добавляй до 5 фото к наблюдению и собирай свою фотоколлекцию. Фотогод — это рейтинг по числу видов, снятых за год. Здесь же видно, каких птиц ты уже видел, но ещё не сфотографировал.

БОЛЕЕ 11 000 ВИДОВ
Фото, голоса птиц, размеры, охранный статус, страны и названия на десятках языков. Поиск по-русски, по-английски и по латыни. Каталог открыт без регистрации.

ТВОИ МЕСТА НА КАРТЕ
Сохраняй точки для наблюдений, смотри статистику по каждой и отмечай места, где хочешь побывать.

СООБЩЕСТВО
Следи за свежими наблюдениями, смотри рейтинг по своей стране и сравнивай список с другим бёрдером: общие виды и уникальные находки.

ПРИВАТНОСТЬ — НА ТВОЙ ВЫБОР
Профиль, дневники и наблюдения можно скрыть или открыть всем. Для каждого наблюдения ты решаешь, увидят ли другие точное место или только примерную область со смещённым центром. Приложение можно закрыть на отпечаток пальца или распознавание лица.

А ЕЩЁ
• Награды и ближайшая цель на главном экране
• Импорт наблюдений из выгрузки eBird (CSV)
• Экспорт всех своих данных в любой момент
• Птица дня для твоей страны
• Сравнение двух видов или двух стран
• Светлая и тёмная темы, вертикальная и горизонтальная ориентация, телефоны и планшеты
• Русский и английский языки

DiBird бесплатен: без рекламы и подписки.

DiBird не связан с eBird и Корнеллской орнитологической лабораторией.
```
