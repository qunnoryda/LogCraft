import type { CategoryId, Confidence, Severity } from '../types';

export interface Rule {
  id: string;
  category: CategoryId;
  severity: Severity;
  title: string;
  summary: string;
  explanation: string;
  steps: string[];
  patterns: RegExp[];
  confidence: Confidence;
  tags: string[];
  /** Если найдено правило из этого списка, текущее (более общее) правило не показывается. */
  supersededBy?: string[];
}

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  java: 'Java',
  memory: 'Память',
  mods: 'Моды',
  graphics: 'Графика',
  world: 'Мир',
  network: 'Сеть',
  auth: 'Аккаунт',
  resources: 'Ресурсы',
  launcher: 'Лаунчер',
  performance: 'Производительность',
  other: 'Другое',
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: 'Критическая',
  error: 'Ошибка',
  warning: 'Предупреждение',
  info: 'Заметка',
};

export const SEVERITY_SHORT: Record<Severity, string> = {
  critical: 'Крит.',
  error: 'Ошибка',
  warning: 'Внимание',
  info: 'Инфо',
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: 'Высокая',
  medium: 'Средняя',
  low: 'Низкая',
};

const modDependencySuperseded = [
  'mixin-failed',
  'mod-missing-dependency',
  'mod-version-mismatch',
  'mod-duplicate',
  'corrupt-jar',
];

export const RULES: Rule[] = [
  {
    id: 'java-version',
    category: 'java',
    severity: 'critical',
    title: 'Неподходящая версия Java',
    summary: 'Игра или мод запускаются на Java, которая старше, чем требуется.',
    explanation:
      'Байт-код классов собран под более новую версию Java, чем запущена сейчас. Minecraft 1.20.5+ и современные моды требуют Java 21, версии 1.18–1.20.4 — Java 17, а старые сборки вроде 1.12.2 — Java 8.',
    steps: [
      'Установите нужную версию Java: обычно Java 21 для Minecraft 1.20.5+ или Java 17 для 1.18–1.20.4.',
      'В настройках лаунчера укажите путь к новой Java в поле «Java Runtime» или «Исполняемый файл Java».',
      'Полностью перезапустите лаунчер и игру — новая версия Java применяется только при следующем запуске.',
    ],
    patterns: [
      /UnsupportedClassVersionError/i,
      /has been compiled by a more recent version of the Java Runtime/i,
      /only recognizes class file versions up to/i,
    ],
    confidence: 'high',
    tags: ['java', 'class-version'],
  },
  {
    id: 'java-too-new',
    category: 'java',
    severity: 'error',
    title: 'Загрузчик не поддерживает новую Java',
    summary: 'Установленная версия Java слишком новая для этого загрузчика или мода.',
    explanation:
      'Старые версии Forge, Fabric, OptiFine и их библиотек (ASM, LaunchWrapper, Mixin) не умеют читать классы новых версий Java. Например, Forge для 1.16.5 часто не работает на Java 17 без дополнительных исправлений.',
    steps: [
      'Установите Java, рекомендованную для сборки: Java 8 для 1.12.2 и старше, Java 17 для 1.18–1.20.4, Java 21 для 1.20.5+.',
      'Переключите Java в настройках лаунчера именно для этого профиля.',
      'Обновите загрузчик (Forge / Fabric / NeoForge) до актуальной версии для вашей версии игры.',
    ],
    patterns: [/Unsupported class file major version/i],
    confidence: 'high',
    tags: ['java', 'asm', 'loader'],
  },
  {
    id: 'java-not-found',
    category: 'java',
    severity: 'error',
    title: 'Лаунчер не может найти Java',
    summary: 'Установленная Java не найдена или лаунчер не может её запустить.',
    explanation:
      'Лаунчер не находит исполняемый файл Java по стандартному пути, либо указанный в настройках путь устарел после обновления или переустановки Java.',
    steps: [
      'Проверьте, что Java установлена: откройте терминал и выполните `java -version`.',
      'Пропишите полный путь к javaw.exe в настройках лаунчера.',
      'Если файл отсутствует, переустановите Java с официального сайта.',
    ],
    patterns: [
      /Java (?:executable|runtime) (?:was )?not found/i,
      /Could not find (?:a )?Java/i,
      /Unable to locate Java/i,
      /No Java runtime/i,
      /Failed to find (?:a )?Java/i,
      /Java .* (?:is not installed|could not be found)/i,
    ],
    confidence: 'high',
    tags: ['java', 'launcher'],
  },
  {
    id: 'out-of-memory',
    category: 'memory',
    severity: 'critical',
    title: 'Не хватает оперативной памяти',
    summary: 'Игре не хватило выделенной памяти (OutOfMemoryError).',
    explanation:
      'Java-машине не хватило памяти в куче (heap) или в служебной области Metaspace. Чаще всего это происходит из-за слишком маленького параметра -Xmx, тяжёлых модов, утечки памяти или запуска 32-битной Java.',
    steps: [
      'Увеличьте выделенную память (-Xmx) в настройках лаунчера: обычно 4–6 ГБ для сборок с модами, но не больше 60–70% от объёма ОЗУ компьютера.',
      'Закройте браузер и другие тяжёлые программы перед запуском игры.',
      'Убедитесь, что используется 64-битная Java — 32-битная не сможет выделить больше ~1,5 ГБ.',
      'Если ошибка повторяется через несколько минут игры, ищите мод с утечкой памяти: убирайте моды по половинам и проверяйте результат.',
    ],
    patterns: [
      /OutOfMemoryError/i,
      /Java heap space/i,
      /GC overhead limit exceeded/i,
      /Could not reserve enough space for (?:object heap|\d+KB object heap)/i,
      /There is insufficient memory for the Java Runtime Environment/i,
      /Failed to allocate memory/i,
    ],
    confidence: 'high',
    tags: ['memory', 'jvm'],
  },
  {
    id: 'mod-missing-dependency',
    category: 'mods',
    severity: 'critical',
    title: 'Не хватает обязательных модов',
    summary: 'Один или несколько модов требуют зависимость, которой нет в папке mods.',
    explanation:
      'Загрузчик остановил запуск, потому что для работы мода не хватает другого мода или библиотеки. Без него игра не сможет корректно загрузить сборку.',
    steps: [
      'Установите отсутствующие моды из строк улик — их версии должны подходить именно вашей версии Minecraft и загрузчику.',
      'Скачивайте зависимости только с официальных страниц (Modrinth, CurseForge, GitHub), избегая сторонних сборок.',
      'Проверьте папку mods: файл зависимости должен лежать прямо в ней и иметь расширение .jar.',
    ],
    patterns: [
      /requires (?:any version|version [^,\n]+) of [^,\n]+, which is missing/i,
      /Actual version:\s*'\[MISSING\]'/i,
      /Missing mods:/i,
      /Missing required (?:mod|dependency)/i,
      /Missing dependencies?:/i,
    ],
    confidence: 'high',
    tags: ['mods', 'dependency'],
  },
  {
    id: 'mod-version-mismatch',
    category: 'mods',
    severity: 'error',
    title: 'Конфликт версий модов',
    summary: 'Установленная версия зависимости не подходит требуемому диапазону.',
    explanation:
      'Мод требует конкретную версию другого мода, а в папке лежит несовместимая. Загрузчик блокирует запуск, чтобы избежать ошибок уже во время игры.',
    steps: [
      'Сверьте версии из строк улик: обновите или откатите зависимый мод до подходящей версии.',
      'Убедитесь, что все моды собраны под одну версию Minecraft и один загрузчик (Fabric / Forge / NeoForge / Quilt).',
      'Если мод ещё не обновился под новую версию зависимости, временно уберите его и проверьте запуск.',
    ],
    patterns: [
      /but only the wrong version is present/i,
      /requires .+ of .+, which is incompatible/i,
      /Actual version:\s*'(?!\[MISSING\])[^']+'/i,
    ],
    confidence: 'high',
    tags: ['mods', 'versions'],
  },
  {
    id: 'mod-duplicate',
    category: 'mods',
    severity: 'error',
    title: 'Дублирующиеся моды',
    summary: 'В папке mods найдено несколько копий одного и того же мода.',
    explanation:
      'Загрузчик обнаружил два файла с одинаковым ID мода. Обычно это старая и новая версии одновременно, либо мод установлен и в папку mods, и в папку конкретной версии игры.',
    steps: [
      'Удалите из папки mods старую или лишнюю копию мода — оставьте только одну версию.',
      'Проверьте, что мод не установлен повторно в папке versions/.../mods или через настройки лаунчера.',
      'Перезапустите игру и убедитесь, что предупреждение о дубликате исчезло.',
    ],
    patterns: [
      /Duplicate mods? found/i,
      /Found duplicate mods?/i,
      /Mod .+ is a duplicate/i,
      /Duplicate mod (?:file|id|:)/i,
    ],
    confidence: 'high',
    tags: ['mods', 'duplicate'],
  },
  {
    id: 'mod-resolution',
    category: 'mods',
    severity: 'error',
    title: 'Загрузчик не смог собрать список модов',
    summary: 'Обнаружен конфликт или неполный набор модов; запуск остановлен.',
    explanation:
      'Загрузчик модов не смог построить корректный набор модов. В большинстве случаев точная причина указана в соседних строках: отсутствующая зависимость, неподходящая версия или дубликат.',
    steps: [
      'Найдите в логе первую строку с «requires», «incompatible» или «duplicate» — она указывает на конкретный мод.',
      'Обновите все моды и загрузчик до версий для вашей версии Minecraft.',
      'Если причина неясна, отключайте моды по половинам, пока сборка не начнёт запускаться.',
    ],
    patterns: [
      /Mod resolution (?:encountered an incompatible mod set|failed|error)/i,
      /Incompatible mods found/i,
      /Missing or unsupported mandatory dependencies/i,
      /Mod resolution exception/i,
    ],
    confidence: 'medium',
    tags: ['mods', 'resolution'],
    supersededBy: ['mod-missing-dependency', 'mod-version-mismatch', 'mod-duplicate'],
  },
  {
    id: 'corrupt-jar',
    category: 'mods',
    severity: 'error',
    title: 'Повреждённый JAR-файл мода',
    summary: 'Загрузчик не может прочитать архив мода или библиотеки.',
    explanation:
      'JAR-файл скачан не полностью, повреждён при распаковке или вообще не является модом. Загрузчик падает при попытке открыть такой архив.',
    steps: [
      'Найдите файл из строки улик (обычно указан путь в mods/) и удалите его.',
      'Скачайте мод заново с официального источника и проверьте размер файла.',
      'Не распаковывайте JAR-файлы модов и не переименовывайте их в .zip — положите скачанный файл в mods как есть.',
    ],
    patterns: [
      /zip END header not found/i,
      /Invalid or corrupt jarfile/i,
      /zip file is empty/i,
      /error in opening zip file/i,
      /The archive is corrupt/i,
      /Invalid mod file/i,
      /Corrupt(?:ed)? (?:mod )?(?:jar|zip|archive)/i,
    ],
    confidence: 'high',
    tags: ['mods', 'jar', 'corrupt'],
  },
  {
    id: 'mixin-failed',
    category: 'mods',
    severity: 'error',
    title: 'Mixin не смог применить патч',
    summary: 'Мод не смог внедриться в код игры: чаще всего из-за несовместимости с версией Minecraft или другим модом.',
    explanation:
      'Mixin-библиотека изменяет классы игры при запуске. Если целевой метод изменился в другой версии игры или его уже изменил другой мод, применение патча падает с ошибкой.',
    steps: [
      'Найдите в уликах имя мода или mixin-конфигурации — именно он вызвал сбой.',
      'Обновите этот мод до версии для вашей версии Minecraft и загрузчика либо временно удалите его.',
      'Проверьте, нет ли в сборке двух модов, меняющих одно и то же (например, OptiFine и Sodium или два оптимизатора одновременно).',
      'Если ошибка появилась после добавления одного мода — запустите игру без него, чтобы подтвердить причину.',
    ],
    patterns: [
      /MixinApplyError/i,
      /MixinTransformerError/i,
      /Mixin apply (?:for mod )?.*failed/i,
      /failed to apply mixin/i,
      /Critical injection failure/i,
      /InjectionError/i,
      /InvalidInjectionException/i,
      /Mixin .* failed to (?:apply|inject|load)/i,
      /Error loading mixins/i,
      /Mixin config .* (?:failed|could not be applied)/i,
    ],
    confidence: 'high',
    tags: ['mods', 'mixin'],
  },
  {
    id: 'mod-load-error',
    category: 'mods',
    severity: 'error',
    title: 'Ошибка загрузки модов',
    summary: 'Во время инициализации модов произошло исключение.',
    explanation:
      'Один из модов выбросил ошибку при загрузке или инициализации. Причиной может быть несовместимость, отсутствующая зависимость или баг самого мода.',
    steps: [
      'Посмотрите на первую строку с «Caused by» рядом с ошибкой — там обычно указан виновный мод или класс.',
      'Обновите подозрительный мод и его зависимости до версий для вашей сборки.',
      'Если ошибка осталась, временно уберите мод и проверьте запуск; при необходимости отправьте автору мода полный лог.',
    ],
    patterns: [
      /Failed to (?:load|initialize|create) mod/i,
      /Error loading mods?/i,
      /Mod loading has failed/i,
      /Could not load mod/i,
      /Exception loading mods/i,
      /Failed to create mod instance/i,
    ],
    confidence: 'medium',
    tags: ['mods', 'loading'],
    supersededBy: modDependencySuperseded,
  },
  {
    id: 'no-class-def',
    category: 'mods',
    severity: 'error',
    title: 'Не найден класс или библиотека',
    summary: 'Игра ссылается на класс, которого нет в classpath.',
    explanation:
      'Часть кода пытается использовать класс из отсутствующей или несовместимой библиотеки. Часто это следствие неполной установки, конфликта модов или устаревшей зависимости.',
    steps: [
      'Проверьте целостность файлов игры в лаунчере — возможно, не хватает библиотеки.',
      'Обновите моды и их зависимости; убедитесь, что Fabric API / Forge / NeoForge соответствуют версии игры.',
      'Найдите имя класса из улик в интернете или в логе — оно часто подсказывает, какому моду оно нужно.',
    ],
    patterns: [/NoClassDefFoundError/i, /ClassNotFoundException/i],
    confidence: 'medium',
    tags: ['mods', 'classpath'],
    supersededBy: ['mixin-failed'],
  },
  {
    id: 'no-such-method',
    category: 'mods',
    severity: 'error',
    title: 'Несовместимость версий модов или API',
    summary: 'Код вызывает метод или поле, которого нет в установленной версии библиотеки.',
    explanation:
      'Мод собран под другую версию Minecraft, загрузчика или зависимого мода. Во время выполнения он обращается к методу, который был переименован или удалён.',
    steps: [
      'Обновите все моды до версий для вашей версии Minecraft и загрузчика — особенно Fabric API, Forge, NeoForge, GeckoLib, Architectury и другие библиотеки.',
      'Проверьте, не осталось ли модов от другой версии игры или другого загрузчика.',
      'Если проблема сохраняется, найдите в уликах имя класса и удалите или замените мод, которому оно принадлежит.',
    ],
    patterns: [/NoSuchMethodError/i, /NoSuchFieldError/i, /AbstractMethodError/i, /IncompatibleClassChangeError/i],
    confidence: 'high',
    tags: ['mods', 'versions', 'api'],
    supersededBy: ['mixin-failed'],
  },
  {
    id: 'opengl',
    category: 'graphics',
    severity: 'critical',
    title: 'Проблема с OpenGL или видеодрайвером',
    summary: 'Игра не смогла создать окно или OpenGL-контекст.',
    explanation:
      'Minecraft использует OpenGL через GLFW. Ошибка обычно означает, что видеодрайвер устарел, установлен не тот драйвер, игра запускается не на той видеокарте или нужный компонент OpenGL недоступен.',
    steps: [
      'Обновите драйвер видеокарты с сайта NVIDIA, AMD или Intel (не через центр обновлений Windows).',
      'В параметрах графики Windows укажите для javaw.exe дискретную видеокарту, если в компьютере есть и встроенная, и отдельная.',
      'Удалите шейдеры и временно отключите моды, меняющие рендер (OptiFine, Sodium, Iris, Embeddium), чтобы проверить чистый запуск.',
      'Если не помогает, переустановите Java нужной разрядности и проверьте поддержку OpenGL 3.2+ (например, утилитой GPU Caps Viewer).',
    ],
    patterns: [
      /GLFW error/i,
      /Pixel format not accelerated/i,
      /The driver does not appear to support OpenGL/i,
      /Failed to create (?:a )?window/i,
      /Couldn't set pixel format|SetPixelFormat failed/i,
      /Failed to make context current/i,
      /Unable to create (?:an )?OpenGL context|OpenGL context creation failed/i,
      /Unsupported OpenGL version|OpenGL \d+(?:\.\d+)? (?:is )?not supported/i,
      /org\.lwjgl\.opengl\.GLException/i,
      /EXCEPTION_ACCESS_VIOLATION.*(?:nvoglv|atio6axx|ig7icd|opengl32|amdxx)/i,
    ],
    confidence: 'high',
    tags: ['graphics', 'opengl', 'drivers'],
  },
  {
    id: 'native-crash',
    category: 'graphics',
    severity: 'critical',
    title: 'Нативный сбой JVM',
    summary: 'Java-машина аварийно завершилась из-за ошибки в нативном коде.',
    explanation:
      'JVM упала не из-за обычного исключения, а из-за сбоя в машинном коде: драйвера видеокарты, нативной библиотеки мода или самой Java. Подробности обычно лежат в файле hs_err_pid….log рядом с игрой.',
    steps: [
      'Найдите в папке игры файл hs_err_pid….log и посмотрите начало файла — там указан проблемный модуль (часто драйвер видеокарты или ntdll.dll).',
      'Обновите драйвер видеокарты и Java, затем проверьте запуск без модов.',
      'Если краш повторяется с модом, содержащим нативные библиотеки (шейдеры, оптимизации), удалите или обновите его.',
      'Проверьте оперативную память: ошибки ACCESS_VIOLATION могут проявляться при нестабильной памяти или разгоне.',
    ],
    patterns: [
      /A fatal error has been detected by the Java Runtime Environment/i,
      /EXCEPTION_ACCESS_VIOLATION/i,
      /EXCEPTION_STACK_OVERFLOW/i,
      /EXCEPTION_ILLEGAL_INSTRUCTION/i,
      /SIGSEGV/i,
      /hs_err_pid\d+/i,
    ],
    confidence: 'high',
    tags: ['jvm', 'native', 'crash'],
  },
  {
    id: 'world-corruption',
    category: 'world',
    severity: 'critical',
    title: 'Повреждение мира или чанка',
    summary: 'Игра не смогла загрузить или прочитать данные мира.',
    explanation:
      'Файлы региона (.mca) или данные чанка повреждены, либо мир был открыт в версии игры или с модами, которые изменили формат данных. Иногда причина — внезапное завершение игры или ошибка диска.',
    steps: [
      'Сделайте резервную копию папки мира (saves/…) прежде чем что-либо менять.',
      'Попробуйте загрузить более раннюю резервную копию мира, если она есть.',
      'Если мир открывался в более новой версии игры, запустите его именно в ней; переход на старую версию может повредить данные.',
      'Верните моды, которые добавляли блоки, предметы или измерения в этот мир: без них игра может не найти данные.',
      'Для восстановления отдельных чанков используйте утилиты вроде Region Fixer, но только на копии мира.',
    ],
    patterns: [
      /Failed to (?:load|read) (?:world|level|chunk|region)/i,
      /Exception reading .*\.mca/i,
      /\.mca.*(?:corrupt|failed|error)/i,
      /Region file .* (?:corrupt|invalid|failed|does not exist|is missing)/i,
      /Chunk .* (?:is missing|corrupt|failed to load)/i,
      /Level is corrupted|world (?:is )?corrupt(?:ed)?/i,
      /Unknown block state|Missing palette entry|palette entry .* (?:out of bounds|invalid)/i,
      /ZipException.*(?:region|chunk|\.mca)/i,
      /DataVersion .*(?:newer|unsupported|higher)/i,
      /Cannot load (?:world|level|chunk)/i,
      /Failed to get chunk/i,
    ],
    confidence: 'high',
    tags: ['world', 'chunk', 'region'],
  },
  {
    id: 'missing-registry',
    category: 'mods',
    severity: 'error',
    title: 'Мир ссылается на удалённый мод',
    summary: 'В данных мира встречаются блоки, предметы или сущности из отсутствующего мода.',
    explanation:
      'Мир был создан с модом, которого сейчас нет в сборке (или его версия сильно изменилась). Игра не может найти запись в реестре и выдаёт ошибку при загрузке.',
    steps: [
      'Верните мод, который добавлял эти блоки или предметы, в сборку — желательно той же версии, что и раньше.',
      'Если мод удалён намеренно, сделайте резервную копию мира и используйте утилиты очистки реестров (например, MCASelector) только на копии.',
      'Не загружайте такой мир без резервной копии: игра может удалить или заменить проблемные объекты.',
    ],
    patterns: [
      /Missing registry(?: entries| entry)?[: ]/i,
      /Unknown registry (?:key|entry|element)/i,
      /Registry .* (?:is missing|not found)/i,
      /Missing .* (?:in|from) registry/i,
      /Missing element .*minecraft:/i,
      /Missing (?:block|item|entity) .*minecraft:/i,
    ],
    confidence: 'high',
    tags: ['world', 'registry', 'mods'],
  },
  {
    id: 'datapack-error',
    category: 'resources',
    severity: 'warning',
    title: 'Ошибка в датапаке',
    summary: 'Датапак не загрузился: ошибка в JSON, структуре или версии формата.',
    explanation:
      'Игра нашла датапак, но не смогла прочитать один из его файлов. Чаще всего это синтаксическая ошибка в JSON или датапак собран для другой версии Minecraft.',
    steps: [
      'Найдите имя датапака или файла в строках улик и проверьте его JSON на синтаксические ошибки (запятые, кавычки, скобки).',
      'Убедитесь, что датапак предназначен для вашей версии Minecraft; обновите его или удалите.',
      'Если датапак устанавливали вручную, проверьте путь: world/datapacks/<имя>/pack.mcmeta.',
    ],
    patterns: [
      /Couldn't parse data file/i,
      /Failed to (?:load|parse) data ?pack/i,
      /Error (?:while )?loading data ?pack/i,
      /Couldn't load (?:data ?pack|recipe|loot table|advancement|predicate)/i,
      /Parsing error loading (?:recipe|loot table|advancement|data pack)/i,
      /Failed to parse (?:recipe|loot table|advancement|data file|pack\.mcmeta)/i,
      /Datapack .* (?:failed|error|invalid)/i,
      /Invalid data ?pack/i,
    ],
    confidence: 'medium',
    tags: ['datapack', 'json'],
  },
  {
    id: 'resourcepack-error',
    category: 'resources',
    severity: 'warning',
    title: 'Ошибка в ресурспаке',
    summary: 'Ресурспак не загрузился или содержит некорректные файлы.',
    explanation:
      'Ресурспак повреждён, собран для другой версии игры или содержит ошибку в pack.mcmeta либо JSON-моделях. Игра может продолжить запуск, но часть текстур и звуков будет отсутствовать.',
    steps: [
      'Определите ресурспак из строк улик и временно отключите его в настройках игры.',
      'Проверьте, что ресурспак предназначен для вашей версии Minecraft; обновите его.',
      'Если ресурспак собран вручную, проверьте pack.mcmeta и синтаксис JSON-файлов.',
    ],
    patterns: [
      /Failed to (?:load|parse) resource ?pack/i,
      /Couldn't (?:load|parse) resource ?pack/i,
      /Invalid resource ?pack/i,
      /resource ?pack .* (?:failed|invalid|error)/i,
      /Unable to load resource pack/i,
      /pack\.mcmeta.*(?:error|invalid|parse|failed)/i,
    ],
    confidence: 'medium',
    tags: ['resourcepack', 'assets'],
  },
  {
    id: 'missing-assets',
    category: 'resources',
    severity: 'warning',
    title: 'Не найдены модели, текстуры или звуки',
    summary: 'Игра не смогла найти ресурсы, на которые ссылаются моды или ресурспаки.',
    explanation:
      'Мод или ресурспак ссылается на модель, текстуру или звук, которых нет. Обычно это не ломает игру, но объекты могут отображаться с фиолетово-чёрной текстурой или быть беззвучными.',
    steps: [
      'Найдите в уликах название отсутствующего ресурса или мода-источника.',
      'Обновите этот мод или ресурспак до версии для вашей версии Minecraft.',
      'Если ресурспак устарел, отключите его или найдите обновлённую версию у автора.',
    ],
    patterns: [
      /Unable to (?:load|find|play) (?:unknown sound ?event|model|texture|sound|particle|shader)/i,
      /Unknown sound ?event/i,
      /Missing (?:model|texture|sound|sound event|particle)/i,
      /Texture .* (?:not found|missing)/i,
      /Model .* (?:not found|missing)/i,
      /Missing sound for event/i,
    ],
    confidence: 'medium',
    tags: ['assets', 'models', 'textures', 'sounds'],
  },
  {
    id: 'port-in-use',
    category: 'network',
    severity: 'error',
    title: 'Порт уже занят',
    summary: 'Сервер не смог занять сетевой порт, потому что его использует другая программа.',
    explanation:
      'При запуске сервер пытается открыть порт (по умолчанию 25565), но он уже занят другим процессом — например, вторым сервером Minecraft или другой программой.',
    steps: [
      'Закройте другие запущенные серверы Minecraft и проверьте, не висит ли процесс javaw.exe в диспетчере задач.',
      'Измените параметр server-port в файле server.properties на свободный (например, 25566).',
      'Если нужно оставить тот же порт, найдите занявший его процесс командой `netstat -ano | findstr :25565`, а затем закройте его.',
    ],
    patterns: [
      /FAILED TO BIND TO PORT/i,
      /Address already in use/i,
      /java\.net\.BindException/i,
      /Unable to bind to port/i,
      /Port \d+ is already in use/i,
    ],
    confidence: 'high',
    tags: ['server', 'port', 'network'],
  },
  {
    id: 'connection-failed',
    category: 'network',
    severity: 'warning',
    title: 'Не удалось подключиться к серверу',
    summary: 'Клиент не смог установить соединение с сервером или сервисом.',
    explanation:
      'Соединение было отклонено, прервано по таймауту или адрес не удалось разрешить. Это может быть как недоступность сервера, так и блокировка со стороны сети или файрвола.',
    steps: [
      'Проверьте, что сервер запущен и адрес с портом указаны верно.',
      'Попробуйте подключиться без VPN, прокси и сторонних файрволов; при необходимости добавьте javaw.exe в исключения.',
      'Если не открывается сайт или сервис, проверьте соединение с интернетом и DNS.',
    ],
    patterns: [
      /Connection refused/i,
      /java\.net\.ConnectException/i,
      /ConnectTimeoutException/i,
      /Connection timed out/i,
      /AnnotatedConnectException/i,
      /Failed to connect to (?:server|host|address|https?:\/\/|\d)/i,
      /Unable to connect to (?:server|host|https?:\/\/|\d)/i,
      /No route to host/i,
      /UnknownHostException/i,
    ],
    confidence: 'medium',
    tags: ['network', 'connection'],
  },
  {
    id: 'network-protocol',
    category: 'network',
    severity: 'warning',
    title: 'Сбой сетевого протокола',
    summary: 'Соединение с сервером было сброшено или стороны не поняли друг друга.',
    explanation:
      'Клиент и сервер обменялись некорректными или несовместимыми пакетами. Часто это происходит, когда версии игры или моды на клиенте и сервере различаются, либо соединение обрывает сеть.',
    steps: [
      'Убедитесь, что версия Minecraft и набор модов на клиенте совпадают с сервером.',
      'Попробуйте перезайти на сервер и проверьте соединение без VPN и прокси.',
      'Если ошибка повторяется на своём сервере, проверьте логи сервера в момент отключения.',
    ],
    patterns: [
      /Connection reset(?: by peer)?/i,
      /DecoderException/i,
      /EncoderException/i,
      /Bad packet/i,
      /Packet .* (?:larger than I expected|too large|exceeds)/i,
      /Invalid payload|Unknown packet|Unexpected packet/i,
      /network protocol error|protocol mismatch/i,
    ],
    confidence: 'medium',
    tags: ['network', 'protocol', 'netty'],
  },
  {
    id: 'auth-failed',
    category: 'auth',
    severity: 'error',
    title: 'Ошибка авторизации аккаунта',
    summary: 'Игра не смогла подтвердить вход в аккаунт Microsoft или Mojang.',
    explanation:
      'Сессия истекла, токен недействителен или лаунчер не смог получить данные профиля. Без активной сессии невозможен вход на лицензионные серверы.',
    steps: [
      'Выйдите из аккаунта в лаунчере и войдите снова.',
      'Проверьте, что выбран правильный аккаунт и у него есть лицензия Minecraft Java Edition.',
      'Проверьте системное время и часовой пояс — при сильном расхождении токены не проходят проверку.',
      'Если используете сторонний лаунчер, обновите его и попробуйте запуск через официальный лаунчер.',
    ],
    patterns: [
      /Invalid (?:credentials|session|token)/i,
      /AuthenticationException/i,
      /Failed to (?:login|authenticate|verify username)/i,
      /Not authenticated/i,
      /401 Unauthorized/i,
      /Multiplayer session .* (?:failed|invalid|expired)/i,
      /Session has expired/i,
      /Unable to authenticate/i,
      /Failed to obtain access token/i,
      /invalid_grant/i,
      /Failed to fetch (?:user|profile) properties/i,
    ],
    confidence: 'high',
    tags: ['auth', 'account', 'session'],
  },
  {
    id: 'launcher-download',
    category: 'launcher',
    severity: 'warning',
    title: 'Лаунчер не смог загрузить файлы',
    summary: 'Не удалось скачать библиотеки, ресурсы или обновление.',
    explanation:
      'Загрузка файлов прервалась: проблема с интернетом, недоступность серверов, блокировка антивирусом или устаревший лаунчер.',
    steps: [
      'Проверьте подключение к интернету и попробуйте перезапустить лаунчер от имени администратора.',
      'Добавьте папку игры и лаунчер в исключения антивируса и брандмауэра.',
      'Очистите кэш лаунчера или переустановите проблемные файлы, затем повторите запуск.',
    ],
    patterns: [
      /Failed to download/i,
      /Could not download/i,
      /Unable to download/i,
      /Download(?:ing)? .* failed/i,
      /Failed to fetch .*(?:https?:\/\/|libraries|assets|metadata)/i,
    ],
    confidence: 'medium',
    tags: ['launcher', 'download'],
  },
  {
    id: 'file-lock',
    category: 'launcher',
    severity: 'error',
    title: 'Файл занят или нет прав доступа',
    summary: 'Игра не смогла записать или прочитать файл: его удерживает другой процесс или не хватает прав.',
    explanation:
      'Файл открыт другой программой (например, запущен второй экземпляр Minecraft, архиватор или антивирус), либо папка игры находится в защищённом месте, и Windows запрещает запись.',
    steps: [
      'Закройте все запущенные окна Minecraft, лаунчер и архиваторы; проверьте процессы javaw.exe в диспетчере задач.',
      'Добавьте папку игры в исключения антивируса и запустите лаунчер от имени администратора.',
      'Если игра установлена в Program Files или OneDrive, перенесите папку игры в простой путь вроде C:\\Games\\Minecraft.',
    ],
    patterns: [
      /being used by another process/i,
      /The process cannot access the file/i,
      /AccessDeniedException/i,
      /Permission denied/i,
      /Access is denied/i,
      /java\.nio\.file\.FileSystemException/i,
    ],
    confidence: 'medium',
    tags: ['files', 'access', 'windows'],
  },
  {
    id: 'disk-space',
    category: 'launcher',
    severity: 'error',
    title: 'Недостаточно места на диске',
    summary: 'Для записи файлов игре не хватает свободного пространства.',
    explanation:
      'На диске, где расположена игра или система, закончилось место. Java не может сохранить мир, ресурсы или временные файлы.',
    steps: [
      'Освободите несколько гигабайт на диске с игрой и системном диске.',
      'Очистите временные файлы и корзину, проверьте размер папок с логами и старыми мирами.',
      'Если место нужно срочно, перенесите папку игры на другой диск с достаточным объёмом.',
    ],
    patterns: [
      /No space left on device/i,
      /not enough space on the disk/i,
      /There is not enough space/i,
      /insufficient disk space/i,
      /Disk full/i,
    ],
    confidence: 'high',
    tags: ['files', 'disk'],
  },
  {
    id: 'server-overload',
    category: 'performance',
    severity: 'warning',
    title: 'Сервер не успевает за тиками',
    summary: 'Сервер работает медленнее, чем нужно: тики занимают больше 50 мс.',
    explanation:
      'Производительности процессора не хватает для текущей нагрузки: много сущностей, чанков, модов или медленный хостинг. Игроки замечают лаги и рывки.',
    steps: [
      'Проверьте нагрузку на процессор и память сервера в момент лагов.',
      'Уменьшите view-distance и simulation-distance в server.properties, ограничьте количество сущностей и ферм.',
      'Профилируйте сервер с помощью Spark (`/spark profiler`) и найдите самые тяжёлые моды или чанки.',
      'Убедитесь, что сервер не запущен с -Xmx больше, чем доступно памяти хостинга.',
    ],
    patterns: [
      /Can't keep up! Is the server overloaded/i,
      /A single server tick took .* seconds/i,
      /Server thread hung/i,
      /Watchdog.*(?:tick|hung|stopped responding)/i,
      /The server has not responded for/i,
      /Server is overloaded/i,
    ],
    confidence: 'high',
    tags: ['performance', 'server', 'tps'],
  },
];

/** Служебные правила-заглушки для строк, не подошедших под шаблоны. */
export const FALLBACK = {
  unrecognizedError: {
    title: 'Нераспознанные ошибки в логе',
    summary: 'В логе есть строки с уровнем ERROR, но они не совпали с известными шаблонами.',
    explanation:
      'Локальный движок не смог отнести эти ошибки к типовым сбоям Minecraft. Их всё ещё стоит изучить: возможно, проблема редкая или связана с конкретным модом.',
    steps: [
      'Посмотрите строки улик целиком и найдите первую ошибку по времени — часто следующие ошибки являются её следствием.',
      'Проверьте, какой мод или плагин упоминается рядом; обновите его или временно отключите.',
      'Запустите ИИ-разбор, чтобы получить подробный ответ по нестандартной ошибке.',
    ],
    category: 'other' as CategoryId,
    severity: 'error' as Severity,
  },
  unrecognizedWarning: {
    title: 'Предупреждения без известной причины',
    summary: 'В логе есть предупреждения, но они не совпали с известными шаблонами.',
    explanation:
      'Строки уровня WARN не относятся к типовым проблемам, которые умеет определять локальный движок. Часто такие предупреждения безвредны, но иногда указывают на начинающуюся проблему.',
    steps: [
      'Просмотрите строки улик: если предупреждения не влияют на игру, их можно игнорировать.',
      'Если рядом упоминается мод или ресурспак, обновите его до версии для вашей сборки.',
      'Для подробного разбора запустите ИИ-анализ.',
    ],
    category: 'other' as CategoryId,
    severity: 'warning' as Severity,
  },
};
