/* Lumen i18n. Russian is the source language; the dictionary below maps every UI string to English.
   Works in renderers (live DOM translation) and in the main process (menus, dialogs). */
(function (root) {
  const RAW = `
Проводник|File Explorer
Блокнот|Notepad
Калькулятор|Calculator
Приложение|App
Яндекс Браузер|Yandex Browser
Браузер|Browser
Параметры|Settings
Терминал|Terminal
Нет данных курсора|No cursor data
Не удалось собрать курсор|Could not build the cursor
Ошибка применения курсоров|Could not apply the cursors
Не удалось восстановить курсоры|Could not restore the cursors
Lumen Демо|Lumen Demo
Показать окно|Show window
Закрыть окно|Close window
Закрыть все окна|Close all windows
Открепить от дока|Unpin from dock
Закрепить в доке|Pin to dock
Показать ярлык|Show shortcut
Не удалось встроить обои в рабочий стол|Could not attach the wallpaper to the desktop
Открыть Lumen|Open Lumen
Показать / скрыть таскбар|Show / hide taskbar
Следующая сцена обоев|Next wallpaper scene
Своя панель задач|Custom taskbar
Живые обои на рабочем столе|Live wallpaper on the desktop
Умная пауза обоев|Smart wallpaper pause
Экономия GPU|GPU saver
Открыть «Студию»|Open Studio
Показать рабочий стол|Show desktop
Снег и погода на экране|Snow and weather on screen
Снег и погода: включить / выключить|Snow and weather: on / off
Погода|Weather
Снег на весь экран|Snow across the whole screen
Падает поверх всех окон и не мешает: клики проходят насквозь. Включай здесь, снежинкой в доке, в меню у часов или клавишей.|Falls above every window without getting in the way: clicks go straight through. Turn it on here, with the snowflake in the dock, from the tray menu or with a key.
Погода на экране|Weather on screen
Весь экран в миниатюре. Проведи мышкой: хлопья разлетаются|The whole screen in miniature. Move the mouse and the flakes scatter
Как падает|How it falls
Количество|Amount
Размер|Size
Ветер|Wind
Цвет|Colour
Для снега, снежинок, дождя и светлячков|For snow, snowflakes, rain and fireflies
Где и когда|Where and when
Где показывать|Where to show
На рабочем столе — только за окнами, нужны включённые живые обои|Desktop means behind the windows only and needs live wallpaper turned on
Поверх окон|Above windows
Рабочий стол|Desktop
Сугробы|Snowdrifts
Снег копится у нижнего края экрана|Snow piles up along the bottom of the screen
Реагирует на мышь|Reacts to the mouse
Курсор разгоняет хлопья|The pointer blows the flakes away
Показывать в играх и видео на весь экран|Show in full screen games and videos
Выключено — погода сама прячется|When off, the weather hides by itself
Не показывать на скриншотах и записи|Hide from screenshots and recordings
Снег видишь только ты|Only you can see the snow
Меньше — легче для видеокарты|Lower is lighter on the graphics card
Снег|Snow
Яркость|Brightness
Кадры в секунду|Frames per second
Снежинки|Snowflakes
Дождь|Rain
Сакура|Sakura
Листопад|Falling leaves
Светлячки|Fireflies
Снег вкл / выкл|Snow on / off
Погода поверх всего экрана|Weather over the whole screen
снег|snow
Отступ от края экрана|Distance from the screen edge
Выравнивание|Alignment
Для парящей панели|For the floating bar
Слева|Left
По центру|Centre
Справа|Right
Задержка перед скрытием|Delay before hiding
Окна не заходят под панель|Keep windows clear of the bar
Когда авто-скрытие выключено. Если убрать, окна займут весь экран, а панель будет поверх|Applies when auto-hide is off. Turn it off and windows use the whole screen with the bar on top
Прятать в играх и видео на весь экран|Hide in full screen games and videos
Панель вернётся, когда выйдешь из полного экрана|The bar comes back when you leave full screen
Расстояние между иконками|Space between icons
Кнопки на панели|Buttons on the bar
Снежинка|Snowflake
Включает и выключает погоду. Правый клик — её настройки|Turns the weather on and off. Right-click for its settings
Плюс «Все приложения»|The “All apps” plus
Студия Lumen|Lumen Studio
Размер меню|Menu size
Окно с поиском программ|The window with app search
Мини|Mini
Обычное|Normal
Большое|Large
Где открывать|Where to open
Рядом с панелью или посередине экрана|Next to the bar or in the middle of the screen
У панели|By the bar
Восстановить систему (курсоры и панель задач)|Restore system (cursors and taskbar)
Система восстановлена|System restored
Выход|Quit
Экспорт темы Lumen|Export Lumen theme
Тема Lumen|Lumen theme
Импорт темы Lumen|Import Lumen theme
Свои обои|Your wallpaper
Картинки, гифки и видео|Pictures, GIFs and videos
Сначала выберите своё изображение|Choose your picture first
Файл обоев не найден|Wallpaper file not found
Windows отклонила смену обоев|Windows refused to change the wallpaper
Исходные обои не найдены|Original wallpaper not found
Файл исходных обоев не найден|Original wallpaper file not found
Не удалось вернуть обои|Could not restore the wallpaper
Окно|Window
Открыть|Open
Некорректный файл темы|This is not a valid theme file
В файле нет настроек темы Lumen|The file has no Lumen theme settings
Некорректная ссылка|Invalid link
Поддерживаются только http/https|Only http/https links are supported
В манифесте нет версии|The manifest has no version
В манифесте нет ссылки на установщик|The manifest has no installer link
ошибка сети|network error
Манифест слишком большой|The manifest is too large
В манифесте нет контрольной суммы|The manifest has no checksum
Нет ссылки на установщик — сначала проверьте обновления|No installer link yet: check for updates first
Файл не загружен|The file did not download
Контрольная сумма не совпадает — файл повреждён или подменён|Checksum mismatch: the file is damaged or was replaced
Слишком много перенаправлений|Too many redirects
Обновление ещё не скачано|The update is not downloaded yet
Ничего не играет|Nothing playing
Открой плеер|Open a player
Пуск · Lumen|Start · Lumen
Пуск|Start
Все приложения|All apps
Сейчас играет|Now playing
Назад|Previous
Плей/пауза|Play/pause
Вперёд|Next
Нагрузка процессора и памяти|CPU and memory load
Раскладка клавиатуры · клик — переключить|Keyboard layout · click to switch
Часы|Clock
Свернуть все окна|Minimize all windows
Lumen Студия|Lumen Studio
Новая вкладка|New tab
окон|windows
Без названия|Untitled
Включи музыку в любом плеере — Lumen подхватит трек|Play music in any app and Lumen will pick it up
Закрыть|Close
Перемотка|Seek
Предыдущий трек|Previous track
Плей / Пауза|Play / Pause
Следующий трек|Next track
Яндекс Музыка|Yandex Music
Музыка|Music
Неизвестный исполнитель|Unknown artist
Пауза|Pause
Плей|Play
Стеклянный градиент с бликами|Glass gradient with highlights
Тёмное стекло с неоновым контуром|Dark glass with a neon outline
Нежно-розовое стекло|Soft pink glass
Жидкий металл с холодным блеском|Liquid metal with a cold shine
Пиксельный ретро-указатель|Pixel retro pointer
Чистый белый указатель с чёрным контуром|Clean white pointer with a black outline
Чёрное золото с тёплым блеском|Black gold with a warm shine
Кислотный неон на тёмном стекле|Acid neon on dark glass
Жидкое северное сияние|Liquid northern lights
Парящие чернила в стекле|Ink drifting in glass
Туманность и звёздная пыль|Nebula and stardust
Переливающийся жидкий металл|Shimmering liquid metal
Ретро-закат и неоновая сетка|Retro sunset and a neon grid
Преломление света в стекле|Light refracted through glass
Шёлковые дюны жидкого света|Silk dunes of liquid light
Гипнотические кольца света|Hypnotic rings of light
Стеклянные линзы и блики|Glass lenses and highlights
Города не выбраны|No cities selected
Включи музыку в любом плеере|Play music in any app
Закреплено|Pinned
Результаты|Results
Ничего не найдено|Nothing found
Попробуй другое название или встроенное приложение|Try another name or a built-in app
Студия|Studio
Блокировка|Lock
Поиск приложений и игр…|Search apps and games…
Очистить|Clear
Открыть студию|Open Studio
Заблокировать компьютер|Lock the computer
Завершить Lumen|Quit Lumen
Открепить|Unpin
Нажми — док выедет, нажми ещё раз — спрячется|Press once to slide the dock in, again to hide it
Меню Lumen|Lumen menu
Поиск и запуск приложений|Find and launch apps
Это окно с настройками|This settings window
Плеер|Player
Что сейчас играет|What is playing now
Живые обои вкл / выкл|Live wallpaper on / off
Быстро освободить видеокарту|Free up the graphics card quickly
Листает сцены по кругу|Cycles through the scenes
Время и дата, 4 стиля|Time and date, 4 styles
Мировое время|World clock
До четырёх городов|Up to four cities
Календарь|Calendar
Текущий месяц|Current month
Обложка, трек и прогресс|Cover, track and progress
Нагрузка системы|System load
Процессор и память|CPU and memory
Удалить тему|Delete theme
Тема применена|Theme applied
Можно сохранить до 12 тем: удали лишнюю|You can keep up to 12 themes: delete one first
Моя тема|My theme
Тема сохранена|Theme saved
Город|City
не задано|not set
Нажми сочетание…|Press a shortcut…
Сочетание занято другой программой — выбери другое|Another app uses this shortcut: pick a different one
Клик — записать новое сочетание|Click to record a new shortcut
таскбар|taskbar
меню Lumen|Lumen menu
студия|studio
плеер|player
сменить сцену|next scene
Добавь Ctrl, Alt или Win — либо возьми F1–F24|Add Ctrl, Alt or Win, or use F1–F24
Это сочетание уже занято в Lumen|Lumen already uses this shortcut
Клавиши сброшены|Shortcuts reset
Обзор|Overview
Темы|Themes
Таскбар|Taskbar
Обои|Wallpaper
Виджеты|Widgets
Курсоры|Cursors
Настройки|Settings
Горячие клавиши|Keyboard shortcuts
Проверка системы…|Checking the system…
Рабочий стол,|A desktop
который оживает.|that comes alive.
Liquid Glass таскбар, живые GPU-обои, курсоры, которые ты рисуешь сам, и плеер, который показывает, что ты слушаешь.|A Liquid Glass taskbar, live GPU wallpaper, cursors you draw yourself, and a player that shows what you are listening to.
Сменить настроение|Change the mood
Открыть плеер|Open player
Экспорт темы|Export theme
Сцена|Scene
Парящая|Floating
снизу экрана|bottom of the screen
Курсор|Cursor
набор Lumen|Lumen set
Как выглядит сейчас|How it looks now
Живой предпросмотр: обои, иконки, док и часы — всё как на рабочем столе|Live preview: wallpaper, icons, dock and clock, just like on your desktop
Настроить док|Customize dock
Этот компьютер|This PC
Корзина|Recycle Bin
Настроение|Mood
Акцент, стекло и мягкое свечение|Accent, glass and a soft glow
Акцентный градиент|Accent gradient
свои цвета|your colors
Жидкость стекла|Glass fluidity
Плотность дока|Dock density
Скругление|Corner radius
Импорт темы|Import theme
Сброс|Reset
Liquid Glass плеер|Liquid Glass player
То, что ты слушаешь — прямо на рабочем столе|What you are listening to, right on your desktop
Открыть панель|Open panel
Обложка и палитра|Cover and palette
Цвета карточки подстраиваются под альбом|The card takes its colors from the album
Живой визуализатор|Live visualizer
Жидкость, спектр или волна — 3 режима|Liquid, spectrum or wave
Управление и перемотка|Controls and seeking
Play / пауза / треки / позиция через систему|Play, pause, skip and seek through Windows
Любой плеер|Any player
Spotify, Яндекс Музыка, AIMP, браузер — всё, что умеет SMTC|Spotify, Yandex Music, AIMP, your browser: anything with SMTC support
Настроить плеер|Customize player
Сцена обоев|Wallpaper scene
Клик — и фон сменился|One click changes the background
Все обои|All wallpapers
Система|System
Что сейчас работает|What is running now
Весь стиль в один клик|A whole new look in one click
Каждая тема меняет сразу всё: цвета, стекло таскбара, живую сцену и часы. Настроил по-своему — сохрани как свою тему.|Each theme changes everything at once: colors, taskbar glass, live scene and clock. Made it your own? Save it as a theme.
Мои темы|My themes
Сохраняют цвета, таскбар, сцену и расположение виджетов|They keep colors, taskbar, scene and widget layout
Сохранить текущую|Save current
Пока пусто. Настрой внешний вид и нажми «Сохранить текущую».|Nothing here yet. Set up a look you like and press “Save current”.
Панель задач|Taskbar
Свой Liquid Glass таскбар|Your own Liquid Glass taskbar
Заменяет стандартную панель Windows: закреплённые и запущенные приложения, увеличение иконок, часы и медиа-пилюля. Настройки применяются сразу.|Replaces the standard Windows taskbar: pinned and running apps, icon zoom, a clock and a media pill. Changes apply instantly.
Предпросмотр|Preview
Настоящий док в миниатюре — наведи на иконки, потяни за ползунки справа|The real dock in miniature: hover the icons, move the sliders on the right
Парящая · снизу|Floating · bottom
Проекты|Projects
Курсор внутри предпросмотра работает как в настоящем доке|The pointer works here just like on the real dock
Закреплённые приложения|Pinned apps
Всегда видны в доке. Убрать — крестик, добавить — из меню «Пуск»|Always visible in the dock. Remove with the cross, add from the Start menu
Открой «Пуск» в доке → правый клик по приложению → «Закрепить в доке».|Open Start in the dock → right-click an app → “Pin to dock”.
Форма и положение|Shape and position
Режим|Mode
Парящая капсула или полоса во всю ширину|A floating capsule or a full-width bar
Во всю ширину|Full width
Сторона экрана|Screen edge
Где живёт панель|Where the bar lives
Снизу|Bottom
Сверху|Top
Авто-скрытие|Auto-hide
Док прячется за край и плавно выезжает при наведении|The dock hides past the edge and slides in when you point at it
Открывать только клавишей|Open only with a shortcut
Док спрятан, пока не нажмёшь сочетание. Сменить его можно в настройках|The dock stays hidden until you press the shortcut. Change it in Settings
Показывать все открытые программы|Show all open programs
Выключено — в доке только закреплённые приложения|Off: the dock has only pinned apps
Высота панели|Bar height
Скругление углов|Corner radius
Размер иконок|Icon size
Стекло|Glass
Оттенок стекла|Glass tint
База, сквозь которую всё просвечивает|The base everything shows through
Плотность|Density
Размытие фона|Background blur
Насыщенность|Saturation
Сияние кромки|Edge glow
Жидкость|Liquid
Иконки и наполнение|Icons and content
Увеличение иконок|Icon zoom
Радиус увеличения|Zoom radius
Время и дата справа на панели|Time and date on the right of the bar
24-часовой формат|24-hour format
Показывать дату|Show date
Секунды|Seconds
Тикают в часах|Shown in the clock
Медиа-пилюля|Media pill
Трек и кнопки управления прямо в доке|Track and controls right in the dock
Liquid Glass иконки|Liquid Glass icons
Стеклянные иконки встроенных приложений в доке и меню «Пуск»|Glass icons for built-in apps in the dock and Start menu
Стекло под всеми иконками|Glass under every icon
Иконки программ лежат на стеклянных плитках в цвет приложения|App icons sit on glass tiles tinted to match
Маленькие кольца CPU и RAM в доке|Small CPU and RAM rings in the dock
Язык раскладки|Keyboard layout
RU / EN в доке · клик переключает раскладку|RU / EN in the dock · click to switch
Живые обои на GPU|Live GPU wallpaper
Девять процедурных WebGL-сцен в реальном времени, а ещё твои картинки, гифки и видео. Их можно встроить прямо в рабочий стол — за иконками, вместо статичной картинки Windows.|Nine procedural WebGL scenes in real time, plus your own pictures, GIFs and videos. They sit right on the desktop, behind the icons, instead of a static picture.
Проверка…|Checking…
Живые сцены|Live scenes
Реальное время · WebGL · кадры вплоть до частоты монитора|Real time · WebGL · up to your monitor's refresh rate
Живые|Live
Палитра сцены|Scene palette
Выбери сцену слева|Pick a scene
Скорость|Speed
Интенсивность|Intensity
Реакция на курсор|React to the pointer
Сцена тянется за мышкой|The scene follows your mouse
Встроить сцену в рабочий стол Windows|Put the scene on the Windows desktop
Фон студии всегда использует выбранную сцену.|The studio background always uses the selected scene.
Разрешение рендера обоев|Wallpaper render resolution
На рабочий стол сцена растягивается на весь экран. Чем ниже разрешение рендера — тем меньше нагрузка на видеокарту и плавнее всё остальное.|The scene is stretched to fill the screen. A lower render resolution means less work for the graphics card and smoother everything else.
Нативное|Native
Плавность обоев|Wallpaper smoothness
Ограничение кадров живой сцены на рабочем столе. «Макс» идёт с частотой монитора, 30 к/с бережёт видеокарту.|Frame cap for the live scene on the desktop. “Max” matches your monitor, 30 fps is easy on the graphics card.
Макс|Max
Автосмена сцен|Rotate scenes
Lumen сам листает живые сцены через выбранное время|Lumen switches live scenes on its own at the interval you choose
Выкл|Off
1 час|1 hour
Следующая|Next
Умная пауза|Smart pause
Останавливает обои, когда активное окно развёрнуто на весь экран, и снижает кадры, пока открыта Студия. Экономит батарею и GPU без потери картинки.|Stops the wallpaper while a window covers the whole screen and lowers the frame rate while Studio is open. Saves battery and GPU with no visible loss.
Картинка, гифка или видео. Гифки и видео на рабочем столе двигаются|A picture, GIF or video. GIFs and videos move on the desktop
не выбрано|not selected
Стекло на рабочем столе|Glass on your desktop
Часы, мировое время, календарь, музыка и нагрузка системы. Живут прямо на обоях, за иконками, и преломляют сцену под собой.|Clock, world time, calendar, music and system load. They live on the wallpaper, behind the icons, and refract the scene beneath them.
Расположение|Layout
Перетащи виджет мышкой: на рабочем столе он встанет туда же|Drag a widget: it takes the same spot on your desktop
Виджеты живут на слое живых обоев, а он выключен.|Widgets live on the live wallpaper layer, which is turned off.
Включить|Turn on
Что показывать|What to show
Вид|Appearance
Стиль часов|Clock style
Тонкие|Thin
Столбик|Stack
Стрелки|Analog
Размер виджетов|Widget size
Цвета темы|Theme colors
Красить виджеты в акцентный градиент|Color widgets with the accent gradient
Города мирового времени|World clock cities
Время считается по часовым поясам Windows|Uses the standard time zones
Твой курсор. Нарисуй или выбери.|Your cursor. Draw it or pick one.
Наборы применяются по-настоящему: Lumen собирает файлы курсоров (32 и 48 px, 15 ролей), прописывает их в Windows и сохраняет исходную схему, чтобы всё можно было вернуть.|Sets apply to all of Windows: Lumen builds cursor files (32 and 48 px, 15 roles), registers them and keeps your original scheme so you can always go back.
Исходные курсоры Windows|Original Windows cursors
Вернуть исходные|Restore original
Пиксель-редактор курсора|Pixel cursor editor
32×32 · рисуй мышкой, правый клик — ластик. Рисунок сохраняется автоматически|32×32 · draw with the mouse, right-click erases. Saved automatically
Шаблон|Template
точка клика|click point
Так будет выглядеть|How it will look
точка клика — кончик стрелки|the click point is the arrow tip
Цвет кисти|Brush color
свой цвет|custom color
Применить мой курсор|Apply my cursor
Мой курсор заменит указатель, выбор и ссылку. Остальные роли останутся от активного набора.|My cursor replaces the pointer and link cursors. Other roles stay from the active set.
Проверка курсоров|Try the cursors
Наведи мышь — блоки ниже используют твой активный или нарисованный курсор|Hover the blocks below: they use your active or drawn cursor
Обычный указатель|Normal pointer
Наведи сюда|Hover here
Кнопка / ссылка|Button / link
Текст|Text
Наведи и кликни|Hover and click
Загрузка|Loading
Windows крутит свой спиннер|Windows spins its own ring
Что под капотом|Under the hood
15 ролей|15 roles
Указатель, текст, рука, занят, помощь, изменение размера, запрещено и другие|Pointer, text, hand, busy, help, resize, unavailable and more
32 и 48 px|32 and 48 px
Резко на обычных и HiDPI-экранах, с прозрачностью и тенью|Sharp on regular and HiDPI screens, with transparency and shadow
Безопасно|Safe
Исходная схема Windows сохраняется и возвращается одной кнопкой|Your original Windows scheme is kept and comes back with one button
Lumen читает системные медиа-сессии Windows (SMTC): что играет, кто исполнитель, обложку, позицию и кнопки. Работает с любым плеером, который отдаёт метаданные системе.|Lumen reads Windows media sessions (SMTC): track, artist, cover, position and controls. Works with any player that shares them with Windows.
Проверка источника…|Checking the source…
Открыть панель у дока|Open panel by the dock
Предпросмотр панели|Panel preview
Кнопки и перемотка работают прямо отсюда|Buttons and seeking work right here
Стекло и визуализатор|Glass and visualizer
Плотность стекла|Glass density
Визуализатор|Visualizer
Что рисует нижняя часть карточки|What the bottom of the card draws
Спектр|Spectrum
Волна|Wave
Демо-режим|Demo mode
Встроенные треки крутятся по кругу — удобно смотреть плеер без запущенной музыки|Built-in tracks play in a loop, handy for trying the player with no music on
Сейчас в системе|Playing in Windows
Включи трек в любимом плеере|Play a track in your favorite app
Совместимо с Windows 10/11: Spotify, Яндекс Музыка, AIMP, VLC, Telegram, браузеры и другие SMTC-плееры.|Works on Windows 10/11 with Spotify, Yandex Music, AIMP, VLC, Telegram, browsers and other SMTC players.
Всё под контролем|Everything under control
Анимации, автозапуск, тема, системные интеграции и полный откат изменений в один клик.|Animations, autostart, theme, system integration and a full rollback in one click.
Автозапуск с Windows|Start with Windows
Lumen стартует вместе с системой и живёт в трее|Lumen starts with the system and lives in the tray
Запускать свёрнутым в трей|Start minimized to tray
Студия не открывается сама — только док и обои|Studio stays closed: only the dock and wallpaper start
Своя Liquid Glass панель вместо стандартной|A Liquid Glass bar instead of the standard one
Сцена за иконками рабочего стола|The scene behind your desktop icons
Язык и окно|Language and window
Язык Lumen|Lumen language
Меняется сразу во всех окнах, вместе с датами|Changes in every window at once, dates included
Авто|Auto
Окно студии|Studio window
F11 — полный экран в любой момент|F11 toggles full screen any time
Развёрнуто|Maximized
Весь экран|Full screen
Масштаб студии|Studio scale
Разрешение фона студии|Studio background resolution
Если студия подлагивает — поставь «Низкое»|If Studio stutters, choose “Low”
Низкое|Low
Среднее|Medium
Высокое|High
Анимации и эффекты|Animations and effects
Плавность|Smoothness
Красивый Alt+Tab|Beautiful Alt+Tab
Стеклянная 3D-карусель окон вместо стандартной. Выключено — обычный Alt+Tab Windows|A glass 3D carousel of windows. Off: the usual Windows Alt+Tab
свёрнуто|minimized
Ультра — максимум пружинных анимаций и свечений|Ultra: all spring animations and glows
Ультра|Ultra
Обычные|Normal
Зерно плёнки|Film grain
Лёгкая кинематографичная текстура поверх интерфейса|A light cinematic texture over the interface
Блик за курсором|Pointer highlight
Мягкое световое пятно на стеклянных карточках|A soft spot of light on glass cards
Отключает размытие стекла, зерно и блики, снижает кадры фоновых сцен и обоев — для слабых видеокарт, ноутбуков и игр|Turns off glass blur, grain and highlights and lowers background frame rates: for weak graphics cards, laptops and gaming
Тема|Theme
Сохрани всё оформление в файл и перенеси на другой компьютер|Save the whole look to a file and take it to another computer
Сбросить оформление|Reset the look
Работают в любой программе. Esc — отмена, Backspace — убрать сочетание|They work in any app. Esc cancels, Backspace clears a shortcut
По умолчанию|Defaults
Открыть папку данных|Open data folder
Обновить статус|Refresh status
Вернуть всё как было|Put everything back
Исходные курсоры Windows, стандартная панель задач и родные обои. Lumen останется в трее.|Original Windows cursors, the standard taskbar and your own wallpaper. Lumen stays in the tray.
Восстановить систему|Restore system
Автообновление|Automatic updates
Lumen сам проверяет обновления, скачивает установщик и ставит его при выходе|Lumen checks for updates, downloads the installer and runs it when you quit
Не проверялось|Not checked
Автоматически проверять и скачивать|Check and download automatically
Проверка при запуске и каждые 6 часов · установка при выходе из Lumen|Checks at startup and every 6 hours · installs when you quit
Источник обновлений|Update source
Ссылка на latest.json, репозиторий GitHub в виде автор/проект или файл latest.json на диске|A link to latest.json, a GitHub repository as owner/project, or a latest.json file on disk
Файл|File
Сохранить|Save
Проверить сейчас|Check now
Скачать|Download
Установить и перезапустить|Install and restart
Liquid desktop для Windows 11 · Electron|Liquid desktop for Windows 11 · Electron
Свернуть|Minimize
Развернуть|Maximize
Восстановить|Restore
Скрыть в трей|Hide to tray
Разделы|Sections
Плей / пауза|Play / pause
Превью дока|Dock preview
Случайное настроение|Random mood
Акцент 1|Accent 1
Акцент 2|Accent 2
Превью плеера|Player preview
Название темы|Theme name
Кисть|Brush
Ластик|Eraser
Заливка|Fill
Пипетка|Eyedropper
Отменить (Ctrl+Z)|Undo (Ctrl+Z)
Повторить (Ctrl+Y)|Redo (Ctrl+Y)
Сетка|Grid
Свой цвет кисти|Custom brush color
Предыдущий|Previous
Следующий|Next
Свои обои вместо сцены|Your wallpaper instead of a scene
PNG, JPG, WEBP, GIF, MP4 или WEBM. Гифки и видео двигаются прямо на рабочем столе.|PNG, JPG, WEBP, GIF, MP4 or WEBM. GIFs and videos move right on the desktop.
Выбрать файл|Choose file
фон Lumen|Lumen background
сохранено|saved
Твои обои|Your wallpaper
Сделать фоном Lumen|Use as Lumen background
Поставить на рабочий стол|Set on desktop
Вернуть родные обои|Restore my wallpaper
Заменить|Replace
Убрать|Remove
Свои обои убраны|Your wallpaper was removed
Не удалось добавить обои|Could not add the wallpaper
Обои добавлены|Wallpaper added
Обои рабочего стола обновлены|Desktop wallpaper updated
Windows не приняла смену обоев|Windows did not accept the wallpaper
Родные обои Windows возвращены|Your Windows wallpaper is back
Парящая капсула|Floating capsule
сверху|top
снизу|bottom
авто-скрытие|auto-hide
видна всегда|always visible
выключена|off
авто|auto
частота монитора|monitor rate
пауза|paused
эко|eco
нативно|native
работает|running
резервный режим|fallback mode
запускается|starting
на рабочем столе|on the desktop
тест-режим|test mode
ошибка|error
не встроены|not attached
выключены|off
демо-треки|demo tracks
SMTC подключён|SMTC connected
ждёт сессию|waiting for a session
исходные Windows|original Windows
Хелпер недоступен — часть функций ограничена|Helper unavailable: some features are limited
Lumen активен · своя панель задач|Lumen is on · custom taskbar
Lumen активен · панель запускается|Lumen is on · taskbar starting
Lumen активен|Lumen is on
Живые обои|Live wallpaper
Медиа-мост|Media bridge
доступен|available
не найден|not found
ждёт медиа-сессию|waiting for a media session
Папка данных|Data folder
Версия|Version
тест|test
Выключены на рабочем столе|Off on the desktop
Тест-режим: встраивание отключено|Test mode: not attached
Ошибка встраивания|Could not attach
Ожидание встраивания…|Attaching…
Фон студии всегда следует за выбранной сценой или своим фото. На рабочем столе живые обои встраиваются за иконки.|The studio background follows the selected scene or your picture. On the desktop, live wallpaper sits behind the icons.
Демо-режим: встроенные треки|Demo mode: built-in tracks
Источник недоступен|Source unavailable
Ждём медиа-сессию|Waiting for a media session
Проверяем источник обновлений…|Checking the update source…
Готово к установке|Ready to install
Установка…|Installing…
Актуальная версия|Up to date
Ошибка|Error
Не удалось проверить обновления|Could not check for updates
Источник не задан|No source set
Скачано|Downloaded
Установлена последняя версия|You have the latest version
Сначала укажи источник обновлений|Set an update source first
Не удалось скачать обновление|Could not download the update
Установщик недоступен|Installer unavailable
Установщик запущен — Lumen перезапустится|Installer started: Lumen will restart
Нужна ссылка http(s), автор/проект с GitHub или файл .json|Use an http(s) link, a GitHub owner/project or a .json file
Источник обновлений сохранён|Update source saved
Источник обновлений очищен|Update source cleared
Не удалось применить курсор|Could not apply the cursor
Активен|Active
Применить|Apply
Мой курсор активен|My cursor is active
Исходный|Original
активен в системе|active in Windows
Сначала нарисуй что-нибудь на холсте|Draw something on the canvas first
Мой курсор|My cursor
Твой курсор применён к системе|Your cursor now works across Windows
Исходные курсоры Windows возвращены|Original Windows cursors restored
Не удалось вернуть курсоры|Could not restore the cursors
Шаблон стрелки загружен — можно перекрасить|Arrow template loaded: recolor it as you like
Отмена|Cancel
Продолжить|Continue
Тема сохранена в файл|Theme saved to a file
Не удалось сохранить тему|Could not save the theme
Тема загружена|Theme loaded
Не удалось прочитать файл темы|Could not read the theme file
Сбросить оформление?|Reset the look?
Акцент, таскбар, обои, курсоры, плеер и эффекты вернутся к значениям по умолчанию. Автозапуск и системные интеграции не трогаем.|Accent, taskbar, wallpaper, cursors, player and effects go back to defaults. Autostart and system integration stay as they are.
Сбросить|Reset
Оформление сброшено|Look reset
Вернуть всё как было?|Put everything back?
Исходные курсоры Windows, стандартная панель задач и родные обои будут восстановлены. Lumen останется работать в трее.|Original Windows cursors, the standard taskbar and your wallpaper will be restored. Lumen keeps running in the tray.
Система возвращена в исходное состояние|Your system is back to how it was
Восстановлено, но с замечаниями — проверьте статус|Restored with some issues: check the status
Выйти из Lumen?|Quit Lumen?
Таскбар, живые обои и курсоры перестанут работать до следующего запуска. Системные настройки Windows будут возвращены автоматически.|The taskbar and live wallpaper stop until the next start. The standard Windows taskbar comes back automatically.
Выйти|Quit
Статус обновлён|Status refreshed
Сервер не отвечает|The server is not responding
`;
  const DICT = new Map();
  for (const line of RAW.split('\n')) { const i = line.indexOf('|'); if (i > 0) DICT.set(line.slice(0, i), line.slice(i + 1)); }
  const CYR = /[А-Яа-яЁё]/;
  // Strings assembled from parts. Captured pieces are translated again.
  const PATTERNS = [
    [/^(\d+) к\/с$/, '$1 fps'], [/^(\d+) мин$/, '$1 min'], [/^(\d+) шт\.$/, '$1'], [/^(\d+) найдено$/, '$1 found'],
    [/^Закрыть все окна \((\d+)\)$/, 'Close all windows ($1)'],
    [/^(\d+) мс$/, '$1 ms'],
    [/^Раскладка: (\S+) · клик — переключить$/, 'Layout: $1 · click to switch'],
    [/^Установить обновление v(\S+) сейчас$/, 'Install update v$1 now'],
    [/^Установлена версия (\S+)\. Укажи ссылку .+$/, 'Version $1 is installed. Set a latest.json link or a GitHub release to turn on automatic updates.'],
    [/^Установлена версия (\S+)$/, 'Version $1 is installed'],
    [/^Доступно (v\S+)$/, '$1 available'], [/^Доступно обновление (v\S+)$/, 'Update $1 is available'],
    [/^Доступна версия (v\S+) · (\S+) МБ\. Установлена (\S+)\.$/, 'Version $1 is available · $2 MB. You have $3.'],
    [/^Доступна версия (v\S+)\. Установлена (\S+)\.$/, 'Version $1 is available. You have $2.'],
    [/^Загрузка (\d+)%$/, 'Downloading $1%'], [/^Скачать (v\S+)$/, 'Download $1'],
    [/^Скачиваем (v\S*) · (\S+) МБ из (\S+) МБ$/, 'Downloading $1 · $2 of $3 MB'],
    [/^Версия (v\S+) скачана \((\S+) МБ\)\. .+$/, 'Version $1 is downloaded ($2 MB). It installs when you quit Lumen or press the button, and Lumen restarts by itself.'],
    [/^Запускаем установщик (v\S*)…$/, 'Starting the $1 installer…'],
    [/^Установлена последняя версия (\S+) · проверено (.+)\.$/, 'You have the latest version, $1 · checked at $2.'],
    [/^Установлена последняя версия (\S+)\.$/, 'You have the latest version, $1.'],
    [/^Обновление (v\S*) скачано$/, 'Update $1 downloaded'],
    [/^Размер файла не совпадает \((\d+) вместо (\d+)\)$/, 'File size mismatch ($1 instead of $2)'],
    [/^Не удалось (проверить|скачать) обновлени[ея]: ([^]+)$/, (m) => (m[1] === 'проверить' ? 'Could not check for updates: ' : 'Could not download the update: ') + tr(m[2])],
    [/^Не удалось запустить установщик: ([^]+)$/, 'Could not start the installer: $1'],
    [/^Установщик запущен \(тест\): ([^]+)$/, 'Installer started (test): $1'],
    [/^(?:Ошибка(?: проверки| загрузки| установки| запуска студии)?|ошибка): ([^]+)$/, (m) => 'Error: ' + tr(m[1])],
    [/^Курсор «(.+)» применён$/, 'Cursor “$1” applied'], [/^набор «(.+)»$/, (m) => 'set “' + tr(m[1]) + '”'],
    [/^Активен: (.+)$/, (m) => 'Active: ' + tr(m[1])], [/^Новое настроение: (.+)$/, 'New mood: $1']
  ];
  function tr(s) {
    const lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0];
    const core = s.trim().replace(/\s+/g, ' ');
    if (!CYR.test(core)) return s;
    const hit = DICT.get(core);
    if (hit != null) return lead + hit + tail;
    for (const [re, out] of PATTERNS) { const m = re.exec(core); if (m) return lead + (typeof out === 'function' ? out(m) : core.replace(re, out)) + tail; }
    for (const sep of [' · ', ' — ']) if (core.includes(sep)) { const parts = core.split(sep), done = parts.map(tr); if (done.some((p, i) => p !== parts[i])) return lead + done.join(sep) + tail; }
    return s;
  }
  let cur = 'ru';
  const listeners = [];
  const api = {
    resolve(pref, system) { return pref === 'ru' || pref === 'en' ? pref : (/^(ru|uk|be|kk)/i.test(system || '') ? 'ru' : 'en'); },
    translate: (s, lang) => (lang === 'en' ? tr(String(s)) : s),
    t: (s) => (cur === 'en' ? tr(String(s)) : s),
    lang: () => cur, locale: () => (cur === 'en' ? 'en-GB' : 'ru-RU'), onChange: (fn) => listeners.push(fn)
  };

  // ---------- live DOM translation ----------
  const src = new WeakMap(); // text node -> { ru, en }
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const roots = [];
  function text(n) {
    const v = n.nodeValue, seen = src.get(n);
    if (cur === 'ru') { if (seen && v === seen.en) n.nodeValue = seen.ru; return; }
    if (seen && (v === seen.en)) return;
    if (!CYR.test(v)) return;
    const en = tr(v); if (en === v) return;
    src.set(n, { ru: v, en }); n.nodeValue = en;
  }
  function attrs(e) {
    for (const a of ATTRS) {
      const v = e.getAttribute(a); if (v == null) continue;
      const map = e._i18n || (e._i18n = {}), seen = map[a];
      if (cur === 'ru') { if (seen && v === seen.en) e.setAttribute(a, seen.ru); continue; }
      if ((seen && v === seen.en) || !CYR.test(v)) continue;
      const en = tr(v); if (en !== v) { map[a] = { ru: v, en }; e.setAttribute(a, en); }
    }
  }
  function walk(n) {
    if (n.nodeType === 3) { text(n); return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.nodeName)) return;
    attrs(n);
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  api.attach = (el) => {
    roots.push(el); walk(el);
    new MutationObserver((list) => {
      if (cur === 'ru') return;
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') text(m.target);
        else attrs(m.target);
      }
    }).observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  api.setLang = (l) => {
    l = l === 'en' ? 'en' : 'ru';
    if (l === cur) return;
    cur = l;
    if (typeof document !== 'undefined') document.documentElement.lang = l;
    roots.forEach(walk);
    listeners.forEach((fn) => fn(l));
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenI18n = api;
})(typeof window !== 'undefined' ? window : this);
