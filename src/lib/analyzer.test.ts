import { describe, expect, it } from 'vitest';
import { SAMPLE_LOGS } from '../data/samples';
import { RULES } from '../data/rules';
import { analyzeLog, classifyLine, computeHealth, extractEnvironment, javaFromClassMajor } from './analyzer';

function sample(id: string): string {
  const found = SAMPLE_LOGS.find((item) => item.id === id);
  if (!found) throw new Error(`No sample ${id}`);
  return found.log;
}

function ruleIds(log: string): string[] {
  return analyzeLog(log, 'test.log').issues.map((issue) => issue.ruleId);
}

describe('демо-логи', () => {
  it('определяет неверную версию Java', () => {
    const analysis = analyzeLog(sample('java-version'), 'latest-java-version.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['java-version']);
    const issue = analysis.issues[0];
    expect(issue.severity).toBe('critical');
    expect(issue.confidence).toBe('high');
    expect(issue.details).toContain('Файл собран под Java 21 (class file 65.0)');
    expect(issue.details).toContain('Запущена Java 17.0.8');
    expect(issue.details).toContain('Запущенная Java поддерживает классы до 61 (Java 17)');
    expect(analysis.environment).toMatchObject({
      minecraftVersion: '1.20.1',
      loader: 'Fabric',
      loaderVersion: '0.15.11',
      javaVersion: '17.0.8',
      modsCount: 32,
    });
    expect(analysis.health.level).toBe('critical');
    expect(analysis.health.score).toBeLessThan(60);
    expect(analysis.stats.errorLines).toBeGreaterThan(0);
    expect(analysis.stats.totalLines).toBeGreaterThan(20);
  });

  it('находит отсутствующие зависимости Fabric и извлекает имена модов', () => {
    const analysis = analyzeLog(sample('missing-dependency'), 'latest-missing-dependency.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['mod-missing-dependency']);
    const issue = analysis.issues[0];
    expect(issue.matchCount).toBeGreaterThanOrEqual(8);
    expect(issue.details).toContain('Не хватает: sodium');
    expect(issue.details.some((d) => d.includes('Sodium Extra (sodium-extra)'))).toBe(true);
    expect(issue.details.some((d) => d.includes("Reese's Sodium Options"))).toBe(true);
    expect(analysis.issues.some((i) => i.ruleId === 'mod-resolution')).toBe(false);
    expect(analysis.environment.modsCount).toBe(48);
    expect(analysis.environment.loaderVersion).toBe('0.15.11');
  });

  it('распознаёт OutOfMemoryError в краш-репорте Forge', () => {
    const analysis = analyzeLog(sample('out-of-memory'), 'crash-out-of-memory.txt');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['out-of-memory']);
    const issue = analysis.issues[0];
    expect(issue.severity).toBe('critical');
    expect(issue.details).toEqual(['Тип ошибки: Java heap space']);
    expect(analysis.environment).toMatchObject({
      minecraftVersion: '1.20.1',
      loader: 'Forge',
      loaderVersion: '47.2.0',
      javaVersion: '17.0.8',
    });
    expect(analysis.environment.os).toContain('Windows 11');
    expect(analysis.issues).toHaveLength(1);
  });

  it('находит ошибку OpenGL/GLFW в ванильном логе', () => {
    const analysis = analyzeLog(sample('opengl'), 'latest-opengl-error.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['opengl']);
    const issue = analysis.issues[0];
    expect(issue.severity).toBe('critical');
    expect(issue.details.some((d) => d.includes('GLFW 65542'))).toBe(true);
    expect(issue.details.some((d) => d.includes('OpenGL'))).toBe(true);
    expect(analysis.environment).toMatchObject({
      minecraftVersion: '1.21.1',
      javaVersion: '21.0.4',
      modsCount: 0,
    });
    expect(analysis.environment.loader).toBeUndefined();
    expect(analysis.issues.map((i) => i.ruleId)).not.toContain('native-crash');
  });
});

describe('правила на синтетических логах', () => {
  it('возвращает пустой список для чистого лога', () => {
    const log = [
      '[12:00:00] [main/INFO] Starting minecraft server version 1.20.1',
      '[12:00:01] [Server thread/INFO] Preparing level "world"',
      '[12:00:02] [Server thread/INFO] Done (2.418s)! For help, type "help"',
      '[12:00:10] [Server thread/INFO] Steve joined the game',
    ].join('\n');
    const analysis = analyzeLog(log, 'clean.log');
    expect(analysis.issues).toEqual([]);
    expect(analysis.health).toMatchObject({ score: 100, level: 'good', label: 'Всё чисто' });
    expect(analysis.severityCounts).toEqual({ critical: 0, error: 0, warning: 0, info: 0 });
    expect(analysis.stats.totalLines).toBe(4);
    expect(analysis.stats.errorLines).toBe(0);
    expect(analysis.environment.minecraftVersion).toBe('1.20.1');
  });

  it('корректно обрабатывает пустой лог', () => {
    const analysis = analyzeLog('', 'empty.log');
    expect(analysis.issues).toEqual([]);
    expect(analysis.stats.totalLines).toBe(0);
    expect(analysis.health.level).toBe('good');
  });

  it('определяет старый загрузчик на новой Java', () => {
    const log = [
      '[main/ERROR] [cpw.mods.modlauncher.Launcher/MODLAUNCHER]: Exception in thread "main" java.lang.IllegalArgumentException: Unsupported class file major version 65',
      '[main/ERROR] [cpw.mods.modlauncher.Launcher/MODLAUNCHER]: \tat cpw.mods.modlauncher.TransformingClassLoader.buildTransformedClassNode(TransformingClassLoader.java:163)',
      'Using Java 21.0.2 from C:\\Program Files\\Java\\jdk-21',
    ].join('\n');
    const analysis = analyzeLog(log, 'forge-old.log');
    expect(ruleIds(log)).toEqual(['java-too-new']);
    expect(analysis.issues[0].details).toContain('Встретился класс под Java 21 (major 65)');
    expect(analysis.issues[0].details).toContain('Запущена Java 21.0.2');
  });

  it('находит занятый порт и извлекает номер порта', () => {
    const log = [
      '[12:00:00] [Server thread/INFO]: Starting minecraft server version 1.20.1',
      '[12:00:00] [Server thread/INFO]: Starting Minecraft server on *:25565',
      '[12:00:00] [Server thread/WARN]: **** FAILED TO BIND TO PORT!',
      '[12:00:00] [Server thread/WARN]: The exception was: java.net.BindException: Address already in use: bind',
      '[12:00:00] [Server thread/WARN]: Perhaps a server is already running on that port?',
    ].join('\n');
    const analysis = analyzeLog(log, 'server.log');
    expect(ruleIds(log)).toEqual(['port-in-use']);
    expect(analysis.issues[0].details).toContain('Порт: 25565');
    expect(analysis.issues[0].matchCount).toBe(2);
    expect(analysis.health.level).toBe('warning');
    expect(analysis.health.score).toBe(80);
  });

  it('различает отсутствующую зависимость и конфликт версий Fabric', () => {
    const mismatch = [
      "[main/ERROR] Mod 'Sodium Extra' (sodium-extra) 0.5.4+mc1.20.1 requires version 0.5.0 or later of sodium, but only the wrong version is present: 0.4.9!",
      '[main/ERROR] Mod resolution encountered an incompatible mod set!',
    ].join('\n');
    expect(ruleIds(mismatch)).toEqual(['mod-version-mismatch']);
    const analysis = analyzeLog(mismatch, 'mismatch.log');
    expect(analysis.issues[0].details).toContain('Конфликт: sodium — нужна версия 0.5.0 or later, установлена 0.4.9');
    expect(analysis.issues[0].details.some((d) => d.includes('Sodium Extra (sodium-extra)'))).toBe(true);

    const missing = [
      "Mod 'Iris' (iris) 1.7.0+mc1.20.1 requires any version of fabric-api, which is missing!",
      'Mod resolution encountered an incompatible mod set!',
    ].join('\n');
    expect(ruleIds(missing)).toEqual(['mod-missing-dependency']);
    expect(analyzeLog(missing, 'missing.log').issues[0].details).toContain('Нужен для: Iris (iris) · подойдёт любая версия');
  });

  it('разбирает Forge-зависимости: MISSING и неподходящая версия', () => {
    const missing = [
      'Missing or unsupported mandatory dependencies:',
      "\tMod ID: 'jei', Requested by: 'create', Expected range: '[15.2,)', Actual version: '[MISSING]'",
    ].join('\n');
    expect(ruleIds(missing)).toEqual(['mod-missing-dependency']);
    const missingAnalysis = analyzeLog(missing, 'forge-deps.log');
    expect(missingAnalysis.issues[0].details).toContain('Не хватает: jei');
    expect(missingAnalysis.issues[0].details).toContain('Нужен для: create · требуется версия [15.2,)');

    const mismatch = [
      'Missing or unsupported mandatory dependencies:',
      "\tMod ID: 'jei', Requested by: 'create', Expected range: '[15.2,)', Actual version: '15.1.0'",
    ].join('\n');
    expect(ruleIds(mismatch)).toEqual(['mod-version-mismatch']);
    const mismatchAnalysis = analyzeLog(mismatch, 'forge-deps.log');
    expect(mismatchAnalysis.issues[0].details).toContain('Конфликт: jei — нужна версия [15.2,), установлена 15.1.0');
    expect(mismatchAnalysis.issues[0].details).toContain('Требует мод: create');
  });

  it('находит дубликаты модов', () => {
    const log = "[main/ERROR] Duplicate mods found for mod id 'examplemod'";
    expect(ruleIds(log)).toEqual(['mod-duplicate']);
  });

  it('находит Mixin-ошибку и подавляет общее правило загрузки модов', () => {
    const log = [
      '[12:00:00] [main/ERROR] (Mixin) Error loading mixins:',
      '[12:00:00] [main/ERROR] (Mixin) org.spongepowered.asm.mixin.throwables.MixinApplyError: Mixin [bettercombat.mixins.json:PlayerAttackMixin] from mod [bettercombat] failed to apply: java.lang.NoSuchMethodError',
      '[12:00:00] [main/ERROR] (Mixin) Failed to load mods: bettercombat',
    ].join('\n');
    const analysis = analyzeLog(log, 'mixin.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['mixin-failed']);
    expect(analysis.issues[0].details).toContain('Проблемный мод: bettercombat');
    expect(analysis.issues[0].details).toContain('Mixin: bettercombat.mixins.json:PlayerAttackMixin');
  });

  it('находит повреждённый JAR и имя файла', () => {
    const log = [
      '[12:00:00] [main/ERROR] Error loading mods: Invalid or corrupt jarfile C:\\Users\\Steve\\AppData\\Roaming\\.minecraft\\mods\\broken-create-0.5.1.jar',
      'java.util.zip.ZipException: zip END header not found',
      '\tat java.base/java.util.zip.ZipFile$Source.findEND(ZipFile.java:1639)',
    ].join('\n');
    const analysis = analyzeLog(log, 'jar.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['corrupt-jar']);
    expect(analysis.issues[0].details).toContain('Проблемный файл: broken-create-0.5.1.jar');
  });

  it('находит проблемы мира, реестра, датапаков и ресурсов', () => {
    const world = 'java.io.IOException: Exception reading C:\\Games\\.minecraft\\saves\\World\\region\\r.0.0.mca';
    expect(ruleIds(world)).toEqual(['world-corruption']);

    const registry = "java.lang.IllegalStateException: Missing registry entry: minecraft:unknown_block";
    expect(ruleIds(registry)).toEqual(['missing-registry']);

    const datapack = "[12:00:00] [main/WARN] Couldn't parse data file minecraft:recipe/example from datapack file:/C:/Games/.minecraft/saves/World/datapacks/MyPack.zip";
    expect(ruleIds(datapack)).toEqual(['datapack-error']);
    const dpIssue = analyzeLog(datapack, 'dp.log').issues[0];
    expect(dpIssue.severity).toBe('warning');
    expect(dpIssue.details).toContain('Проблемный файл: minecraft:recipe/example');
    expect(dpIssue.details).toContain('Пакет: MyPack.zip');

    const assets = '[Render thread/WARN]: Unable to play unknown soundEvent: minecraft:entity.custom.hurt';
    expect(ruleIds(assets)).toEqual(['missing-assets']);
    expect(analyzeLog(assets, 'assets.log').issues[0].details).toContain('Ресурс: minecraft:entity.custom.hurt');
  });

  it('находит сетевые ошибки, авторизацию, лаунчер и систему', () => {
    expect(ruleIds('[Render thread/WARN]: Connection refused: connect')).toEqual(['connection-failed']);
    expect(ruleIds('io.netty.handler.codec.DecoderException: Bad packet id')).toEqual(['network-protocol']);
    expect(ruleIds('[Render thread/ERROR]: Failed to login: Invalid session (Try restarting your game)')).toEqual(['auth-failed']);
    expect(ruleIds('java.io.FileNotFoundException: Failed to download https://piston-meta.mojang.com/mc/game/version_manifest_v2.json')).toEqual(['launcher-download']);
    expect(ruleIds("java.nio.file.FileSystemException: C:\\Games\\.minecraft\\options.txt: The process cannot access the file because it is being used by another process")).toEqual(['file-lock']);
    expect(ruleIds('java.io.IOException: No space left on device')).toEqual(['disk-space']);
    expect(ruleIds("[Server thread/WARN]: Can't keep up! Is the server overloaded? Running 5321ms or 106 ticks behind")).toEqual(['server-overload']);
    expect(ruleIds('java.lang.NoClassDefFoundError: com/example/ModClass')).toEqual(['no-class-def']);
    expect(ruleIds('java.lang.NoSuchMethodError: net.minecraft.class_123.method_456()V')).toEqual(['no-such-method']);
    const nativeLog =
      'A fatal error has been detected by the Java Runtime Environment:\n#  EXCEPTION_ACCESS_VIOLATION (0xc0000005)\n# Problematic frame:\n# C  [nvoglv64.dll+0x1234]';
    expect(ruleIds(nativeLog)).toEqual(['native-crash']);
    const nativeIssue = analyzeLog(nativeLog, 'hs_err.log').issues[0];
    expect(nativeIssue.details).toContain('Проблемный модуль: nvoglv64.dll');
    expect(nativeIssue.severity).toBe('critical');
  });

  it('строит fallback для нестандартного исключения и не дублирует его', () => {
    const log = [
      '[12:00:00] [main/ERROR] [mymod/]: java.lang.IllegalStateException: Something odd happened 42 at 0x1a',
      '[12:00:01] [main/ERROR] [mymod/]: java.lang.IllegalStateException: Something odd happened 43 at 0x2b',
    ].join('\n');
    const analysis = analyzeLog(log, 'generic.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['generic-exception']);
    expect(analysis.issues[0].title).toBe('Необработанное исключение: IllegalStateException');
    expect(analysis.issues[0].matchCount).toBe(2);
    expect(analysis.issues[0].confidence).toBe('low');
    expect(analysis.issues[0].severity).toBe('error');
    expect(analysis.health.level).toBe('warning');
  });

  it('строит fallback для нераспознанной ошибки без исключения', () => {
    const log = '[12:00:00] [main/ERROR] Something strange happened without an exception';
    const analysis = analyzeLog(log, 'unrecognized.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['unrecognized-error']);
    expect(analysis.issues[0].matchCount).toBe(1);
    expect(analysis.issues[0].evidence[0].line).toBe(1);
    expect(analysis.health.score).toBe(80);
  });

  it('строит fallback для нераспознанных предупреждений', () => {
    const log = '[12:00:00] [main/WARN]: Something harmless happened';
    const analysis = analyzeLog(log, 'warn.log');
    expect(analysis.issues.map((i) => i.ruleId)).toEqual(['unrecognized-warning']);
    expect(analysis.issues[0].severity).toBe('warning');
    expect(analysis.health).toMatchObject({ score: 93, level: 'good', label: 'Есть замечания' });
  });

  it('не добавляет fallback, если найдена конкретная ошибка', () => {
    const log = [
      'java.lang.OutOfMemoryError: Java heap space',
      '[12:00:00] [main/ERROR] Some additional strange error line',
    ].join('\n');
    expect(ruleIds(log)).toEqual(['out-of-memory']);
  });

  it('обрезает слишком длинные строки улик', () => {
    const long = `${'x'.repeat(2000)} OutOfMemoryError: Java heap space`;
    const analysis = analyzeLog(long, 'long.log');
    expect(analysis.issues[0].evidence[0].text.length).toBe(700);
    expect(analysis.issues[0].evidence[0].text.endsWith('…')).toBe(true);
  });
});

describe('вспомогательные функции', () => {
  it('классифицирует строки по уровням', () => {
    expect(classifyLine('[12:00:00] [main/ERROR]: boom')).toBe(2);
    expect(classifyLine('[12:00:00] [Render thread/FATAL]: boom')).toBe(2);
    expect(classifyLine('java.lang.RuntimeException: boom')).toBe(2);
    expect(classifyLine('\tat com.example.Foo.bar(Foo.java:10)')).toBe(0);
    expect(classifyLine('[12:00:00] [main/WARN]: hmm')).toBe(1);
    expect(classifyLine('[12:00:00] [main/INFO]: ok')).toBe(0);
    expect(classifyLine('')).toBe(0);
  });

  it('переводит major-версию class file в версию Java', () => {
    expect(javaFromClassMajor(52)).toBe('Java 8');
    expect(javaFromClassMajor(61)).toBe('Java 17');
    expect(javaFromClassMajor(65)).toBe('Java 21');
    expect(javaFromClassMajor(69)).toBe('Java 25');
    expect(javaFromClassMajor(47)).toBe('Java 1.3');
  });

  it('считает оценку состояния', () => {
    expect(computeHealth({ critical: 0, error: 0, warning: 0, info: 0 })).toMatchObject({ score: 100, level: 'good' });
    expect(computeHealth({ critical: 1, error: 0, warning: 0, info: 0 })).toMatchObject({ score: 58, level: 'critical' });
    expect(computeHealth({ critical: 0, error: 1, warning: 0, info: 0 })).toMatchObject({ score: 80, level: 'warning' });
    expect(computeHealth({ critical: 0, error: 0, warning: 1, info: 0 })).toMatchObject({ score: 93, level: 'good' });
    expect(computeHealth({ critical: 0, error: 0, warning: 4, info: 0 }).level).toBe('warning');
    expect(computeHealth({ critical: 5, error: 5, warning: 5, info: 5 }).score).toBe(0);
  });

  it('извлекает окружение из разных форматов логов', () => {
    const env = extractEnvironment(
      [],
      [
        'ModLauncher running: args [--username, Steve, --version, 1.20.1, --gameDir, .]',
        '--fml.forgeVersion, 47.2.5',
        'Java Version: 17.0.9, Microsoft',
      ].join('\n'),
    );
    expect(env.minecraftVersion).toBe('1.20.1');
    expect(env.loader).toBe('Forge');
    expect(env.loaderVersion).toBe('47.2.5');
    expect(env.javaVersion).toBe('17.0.9');
  });

  it('содержит все заявленные правила и уникальные id', () => {
    expect(RULES.length).toBe(28);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const rule of RULES) {
      expect(rule.patterns.length).toBeGreaterThan(0);
      expect(rule.steps.length).toBeGreaterThan(0);
      expect(rule.title.length).toBeGreaterThan(3);
    }
  });
});
