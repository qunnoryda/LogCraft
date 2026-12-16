import type { RuleText } from './rules.types';

/** Английские переводы правил локального анализа. */
export const RULES_EN: Record<string, RuleText> = {
  'java-version': {
    title: 'Unsupported Java version',
    summary: 'The game or a mod runs on a Java version older than required.',
    explanation:
      'The class bytecode was compiled for a newer Java version than the one currently running. Minecraft 1.20.5+ and modern mods require Java 21, versions 1.18–1.20.4 need Java 17, and older builds such as 1.12.2 need Java 8.',
    steps: [
      'Install the required Java version: usually Java 21 for Minecraft 1.20.5+ or Java 17 for 1.18–1.20.4.',
      'In the launcher settings, point to the new Java in the “Java Runtime” or “Java executable” field.',
      'Fully restart the launcher and the game — the new Java version is applied only on the next launch.',
    ],
  },
  'java-too-new': {
    title: 'The loader does not support this Java version',
    summary: 'The installed Java version is too new for this loader or mod.',
    explanation:
      'Older versions of Forge, Fabric, OptiFine and their libraries (ASM, LaunchWrapper, Mixin) cannot read classes from newer Java versions. For example, Forge for 1.16.5 often does not work on Java 17 without additional fixes.',
    steps: [
      'Install the Java version recommended for the pack: Java 8 for 1.12.2 and older, Java 17 for 1.18–1.20.4, Java 21 for 1.20.5+.',
      'Switch Java in the launcher settings specifically for this profile.',
      'Update the loader (Forge / Fabric / NeoForge) to the latest version for your game version.',
    ],
  },
  'java-not-found': {
    title: 'The launcher cannot find Java',
    summary: 'The installed Java was not found or the launcher cannot start it.',
    explanation:
      'The launcher cannot find the Java executable at the default path, or the path in the settings is outdated after updating or reinstalling Java.',
    steps: [
      'Check that Java is installed: open a terminal and run `java -version`.',
      'Enter the full path to javaw.exe in the launcher settings.',
      'If the file is missing, reinstall Java from the official website.',
    ],
  },
  'out-of-memory': {
    title: 'Not enough RAM',
    summary: 'The game ran out of allocated memory (OutOfMemoryError).',
    explanation:
      'The Java virtual machine ran out of heap memory or Metaspace. This usually happens because the -Xmx value is too low, heavy mods are installed, there is a memory leak, or 32-bit Java is being used.',
    steps: [
      'Increase the allocated memory (-Xmx) in the launcher settings: usually 4–6 GB for modded packs, but no more than 60–70% of the computer RAM.',
      'Close the browser and other heavy programs before launching the game.',
      'Make sure you are using 64-bit Java — 32-bit Java cannot allocate more than about 1.5 GB.',
      'If the error returns after a few minutes of play, look for a mod with a memory leak: remove mods in halves and test the result.',
    ],
  },
  'mod-missing-dependency': {
    title: 'Required mods are missing',
    summary: 'One or more mods require a dependency that is not in the mods folder.',
    explanation:
      'The loader stopped the launch because a mod needs another mod or library to work. Without it the game cannot load the pack correctly.',
    steps: [
      'Install the missing mods listed in the evidence lines — their versions must match your Minecraft version and loader.',
      'Download dependencies only from official pages (Modrinth, CurseForge, GitHub) and avoid third-party packs.',
      'Check the mods folder: the dependency file must be directly inside it and have a .jar extension.',
    ],
  },
  'mod-version-mismatch': {
    title: 'Mod version conflict',
    summary: 'The installed dependency version does not match the required range.',
    explanation:
      'A mod requires a specific version of another mod, but an incompatible one is in the folder. The loader blocks the launch to avoid errors later in the game.',
    steps: [
      'Compare the versions in the evidence lines: update or roll back the dependent mod to a suitable version.',
      'Make sure all mods are built for the same Minecraft version and the same loader (Fabric / Forge / NeoForge / Quilt).',
      'If the mod has not been updated for the new dependency version yet, temporarily remove it and test the launch.',
    ],
  },
  'mod-duplicate': {
    title: 'Duplicate mods',
    summary: 'Several copies of the same mod were found in the mods folder.',
    explanation:
      'The loader found two files with the same mod ID. This is usually an old and a new version installed at the same time, or a mod installed both in the mods folder and in the folder for a specific game version.',
    steps: [
      'Delete the old or extra copy of the mod from the mods folder — keep only one version.',
      'Check that the mod is not installed a second time in versions/.../mods or through the launcher settings.',
      'Restart the game and make sure the duplicate warning is gone.',
    ],
  },
  'mod-resolution': {
    title: 'The loader could not resolve the mod list',
    summary: 'A conflict or incomplete set of mods was detected; the launch was stopped.',
    explanation:
      'The mod loader could not build a valid set of mods. In most cases the exact reason is given in nearby lines: a missing dependency, an unsuitable version or a duplicate.',
    steps: [
      'Find the first line in the log containing “requires”, “incompatible” or “duplicate” — it points to the specific mod.',
      'Update all mods and the loader to versions for your Minecraft version.',
      'If the reason is unclear, disable mods in halves until the pack starts launching.',
    ],
  },
  'corrupt-jar': {
    title: 'Corrupted mod JAR file',
    summary: 'The loader cannot read the mod or library archive.',
    explanation:
      'The JAR file was not fully downloaded, got corrupted while unpacking, or is not a mod at all. The loader crashes when trying to open such an archive.',
    steps: [
      'Find the file from the evidence line (usually a path in mods/) and delete it.',
      'Download the mod again from the official source and check the file size.',
      'Do not unpack mod JAR files and do not rename them to .zip — put the downloaded file into mods as is.',
    ],
  },
  'mixin-failed': {
    title: 'Mixin failed to apply a patch',
    summary: 'A mod could not inject into the game code — most often due to incompatibility with the Minecraft version or another mod.',
    explanation:
      'The Mixin library modifies game classes at startup. If the target method changed in another game version or was already modified by another mod, applying the patch fails with an error.',
    steps: [
      'Find the mod or mixin configuration name in the evidence — that is what caused the failure.',
      'Update that mod to a version for your Minecraft version and loader, or temporarily remove it.',
      'Check whether two mods in the pack modify the same thing (for example, OptiFine and Sodium or two optimizers at once).',
      'If the error appeared after adding a single mod, launch the game without it to confirm the cause.',
    ],
  },
  'mod-load-error': {
    title: 'Mod loading error',
    summary: 'An exception occurred while initializing mods.',
    explanation:
      'One of the mods threw an error while loading or initializing. The cause may be incompatibility, a missing dependency or a bug in the mod itself.',
    steps: [
      'Look at the first line with “Caused by” next to the error — it usually names the guilty mod or class.',
      'Update the suspicious mod and its dependencies to versions for your pack.',
      'If the error persists, temporarily remove the mod and test the launch; if needed, send the full log to the mod author.',
    ],
  },
  'no-class-def': {
    title: 'Class or library not found',
    summary: 'The game references a class that is not on the classpath.',
    explanation:
      'Part of the code tries to use a class from a missing or incompatible library. This is often the result of an incomplete installation, a mod conflict or an outdated dependency.',
    steps: [
      'Verify the integrity of the game files in the launcher — a library may be missing.',
      'Update mods and their dependencies; make sure Fabric API / Forge / NeoForge match the game version.',
      'Look up the class name from the evidence online or in the log — it often hints at which mod needs it.',
    ],
  },
  'no-such-method': {
    title: 'Incompatible mod or API versions',
    summary: 'The code calls a method or field that does not exist in the installed library version.',
    explanation:
      'The mod was built for another version of Minecraft, the loader or a dependency. At runtime it calls a method that was renamed or removed.',
    steps: [
      'Update all mods to versions for your Minecraft version and loader — especially Fabric API, Forge, NeoForge, GeckoLib, Architectury and other libraries.',
      'Check that no mods from another game version or loader are left in the folder.',
      'If the problem persists, find the class name in the evidence and remove or replace the mod it belongs to.',
    ],
  },
  opengl: {
    title: 'OpenGL or graphics driver problem',
    summary: 'The game could not create a window or an OpenGL context.',
    explanation:
      'Minecraft uses OpenGL through GLFW. The error usually means the graphics driver is outdated, the wrong driver is installed, the game runs on the wrong GPU, or a required OpenGL component is unavailable.',
    steps: [
      'Update the graphics driver from the NVIDIA, AMD or Intel website (not through Windows Update).',
      'In Windows graphics settings, assign the discrete GPU to javaw.exe if the computer has both integrated and dedicated graphics.',
      'Remove shaders and temporarily disable render-changing mods (OptiFine, Sodium, Iris, Embeddium) to test a clean launch.',
      'If that does not help, reinstall Java of the required bitness and check OpenGL 3.2+ support (for example, with GPU Caps Viewer).',
    ],
  },
  'native-crash': {
    title: 'Native JVM crash',
    summary: 'The Java virtual machine crashed due to an error in native code.',
    explanation:
      'The JVM crashed not because of a regular exception, but because of a failure in machine code: a graphics driver, a native mod library or Java itself. Details are usually in the hs_err_pid….log file next to the game.',
    steps: [
      'Find the hs_err_pid….log file in the game folder and read the beginning — it names the faulty module (often the graphics driver or ntdll.dll).',
      'Update the graphics driver and Java, then test launching without mods.',
      'If the crash repeats with a mod that contains native libraries (shaders, optimizations), remove or update it.',
      'Check the RAM: ACCESS_VIOLATION errors may appear with unstable or overclocked memory.',
    ],
  },
  'world-corruption': {
    title: 'World or chunk corruption',
    summary: 'The game could not load or read the world data.',
    explanation:
      'Region files (.mca) or chunk data are corrupted, or the world was opened in a game version or with mods that changed the data format. Sometimes the cause is an abrupt shutdown or a disk error.',
    steps: [
      'Back up the world folder (saves/…) before changing anything.',
      'Try loading an earlier backup of the world if you have one.',
      'If the world was opened in a newer game version, launch it in that version; downgrading may corrupt the data.',
      'Restore the mods that added blocks, items or dimensions to this world: without them the game may not find the data.',
      'To recover individual chunks, use tools like Region Fixer, but only on a copy of the world.',
    ],
  },
  'missing-registry': {
    title: 'The world references a removed mod',
    summary: 'World data contains blocks, items or entities from a missing mod.',
    explanation:
      'The world was created with a mod that is no longer in the pack (or its version changed significantly). The game cannot find the registry entry and reports an error on load.',
    steps: [
      'Bring back the mod that added these blocks or items — preferably the same version as before.',
      'If the mod was removed intentionally, back up the world and use registry cleanup tools (such as MCASelector) only on a copy.',
      'Do not load such a world without a backup: the game may delete or replace the problematic objects.',
    ],
  },
  'datapack-error': {
    title: 'Datapack error',
    summary: 'The datapack failed to load: an error in JSON, structure or format version.',
    explanation:
      'The game found the datapack but could not read one of its files. Most often this is a JSON syntax error or the datapack was built for another Minecraft version.',
    steps: [
      'Find the datapack or file name in the evidence lines and check its JSON for syntax errors (commas, quotes, brackets).',
      'Make sure the datapack is intended for your Minecraft version; update or remove it.',
      'If the datapack was installed manually, check the path: world/datapacks/<name>/pack.mcmeta.',
    ],
  },
  'resourcepack-error': {
    title: 'Resource pack error',
    summary: 'The resource pack failed to load or contains invalid files.',
    explanation:
      'The resource pack is corrupted, built for another game version, or contains an error in pack.mcmeta or JSON models. The game may continue to launch, but some textures and sounds will be missing.',
    steps: [
      'Identify the resource pack from the evidence lines and temporarily disable it in the game settings.',
      'Check that the resource pack is intended for your Minecraft version; update it.',
      'If the resource pack was made by hand, check pack.mcmeta and the syntax of the JSON files.',
    ],
  },
  'missing-assets': {
    title: 'Models, textures or sounds not found',
    summary: 'The game could not find resources referenced by mods or resource packs.',
    explanation:
      'A mod or resource pack references a model, texture or sound that does not exist. This usually does not break the game, but objects may show a purple-black texture or be silent.',
    steps: [
      'Find the name of the missing resource or source mod in the evidence.',
      'Update that mod or resource pack to a version for your Minecraft version.',
      'If the resource pack is outdated, disable it or look for an updated version from the author.',
    ],
  },
  'port-in-use': {
    title: 'Port is already in use',
    summary: 'The server could not bind the network port because another program is using it.',
    explanation:
      'On startup the server tries to open a port (25565 by default), but it is already taken by another process — for example, a second Minecraft server or another program.',
    steps: [
      'Close other running Minecraft servers and check Task Manager for a lingering javaw.exe process.',
      'Change the server-port setting in server.properties to a free one (for example, 25566).',
      'If you need to keep the same port, find the process using it with `netstat -ano | findstr :25565` and close it.',
    ],
  },
  'connection-failed': {
    title: 'Could not connect to the server',
    summary: 'The client could not establish a connection with the server or service.',
    explanation:
      'The connection was refused, timed out or the address could not be resolved. This may be server unavailability as well as blocking by the network or firewall.',
    steps: [
      'Check that the server is running and the address and port are correct.',
      'Try connecting without a VPN, proxy or third-party firewalls; if needed, add javaw.exe to the exceptions.',
      'If a website or service does not open, check your internet connection and DNS.',
    ],
  },
  'network-protocol': {
    title: 'Network protocol failure',
    summary: 'The connection to the server was reset or the sides could not understand each other.',
    explanation:
      'The client and server exchanged invalid or incompatible packets. This often happens when the game versions or mods on the client and server differ, or the network drops the connection.',
    steps: [
      'Make sure the Minecraft version and set of mods on the client match the server.',
      'Try rejoining the server and check the connection without a VPN or proxy.',
      'If the error repeats on your own server, check the server logs at the moment of disconnect.',
    ],
  },
  'auth-failed': {
    title: 'Account authorization error',
    summary: 'The game could not confirm sign-in to a Microsoft or Mojang account.',
    explanation:
      'The session expired, the token is invalid, or the launcher could not fetch the profile data. An active session is required to join online-mode servers.',
    steps: [
      'Sign out of the account in the launcher and sign in again.',
      'Check that the correct account is selected and that it owns Minecraft Java Edition.',
      'Check the system time and time zone — with a large mismatch tokens fail validation.',
      'If you use a third-party launcher, update it and try launching through the official launcher.',
    ],
  },
  'launcher-download': {
    title: 'The launcher could not download files',
    summary: 'Libraries, resources or an update could not be downloaded.',
    explanation:
      'The file download was interrupted: an internet problem, unavailable servers, antivirus blocking or an outdated launcher.',
    steps: [
      'Check your internet connection and try restarting the launcher as administrator.',
      'Add the game folder and the launcher to antivirus and firewall exceptions.',
      'Clear the launcher cache or reinstall the problematic files, then launch again.',
    ],
  },
  'file-lock': {
    title: 'File is locked or access is denied',
    summary: 'The game could not write or read a file: another process holds it or permissions are missing.',
    explanation:
      'The file is open in another program (for example, a second Minecraft instance, an archiver or antivirus is running), or the game folder is in a protected location and Windows denies writing.',
    steps: [
      'Close all running Minecraft windows, the launcher and archivers; check for javaw.exe processes in Task Manager.',
      'Add the game folder to antivirus exceptions and run the launcher as administrator.',
      'If the game is installed in Program Files or OneDrive, move the game folder to a simple path like C:\\Games\\Minecraft.',
    ],
  },
  'disk-space': {
    title: 'Not enough disk space',
    summary: 'There is not enough free space to write the game files.',
    explanation:
      'The drive where the game or system is located has run out of space. Java cannot save the world, resources or temporary files.',
    steps: [
      'Free up a few gigabytes on the game drive and the system drive.',
      'Clear temporary files and the Recycle Bin, and check the size of logs and old worlds folders.',
      'If space is urgently needed, move the game folder to another drive with enough capacity.',
    ],
  },
  'server-overload': {
    title: 'The server cannot keep up with ticks',
    summary: 'The server is running slower than needed: ticks take more than 50 ms.',
    explanation:
      'The CPU cannot handle the current load: too many entities, chunks, mods or slow hosting. Players notice lag and stuttering.',
    steps: [
      'Check CPU and memory usage on the server during lag.',
      'Reduce view-distance and simulation-distance in server.properties, limit the number of entities and farms.',
      'Profile the server with Spark (`/spark profiler`) and find the heaviest mods or chunks.',
      'Make sure the server is not started with -Xmx larger than the memory available from the host.',
    ],
  },
  'generic-exception': {
    title: 'Unhandled exception: {name}',
    summary: 'The log contains exception {name}, which did not match the known patterns.',
    explanation:
      'This Java exception did not match the typical Minecraft failure patterns. It usually points to a bug in a specific mod, an unusual situation, or a problem that manifested in an unusual way.',
    steps: [
      'Find the first line with this exception in the evidence and look at the “Caused by” lines right below it — they often name the guilty mod or class.',
      'Update mods and the loader to versions for your pack; temporarily disable the mod mentioned nearby.',
      'Run an AI review: the model can analyze the unusual exception using the full log text.',
    ],
  },
  'unrecognized-error': {
    title: 'Unrecognized errors in the log',
    summary: 'The log contains ERROR lines, but they did not match known patterns.',
    explanation:
      'The local engine could not attribute these errors to typical Minecraft failures. They are still worth investigating: the problem may be rare or related to a specific mod.',
    steps: [
      'Read the evidence lines in full and find the first error by time — later errors are often its consequences.',
      'Check which mod or plugin is mentioned nearby; update it or temporarily disable it.',
      'Run an AI review to get a detailed answer about the non-standard error.',
    ],
  },
  'unrecognized-warning': {
    title: 'Warnings with an unknown cause',
    summary: 'The log contains warnings, but they did not match known patterns.',
    explanation:
      'WARN lines do not belong to typical problems the local engine can detect. Such warnings are often harmless, but sometimes they indicate an emerging problem.',
    steps: [
      'Review the evidence lines: if the warnings do not affect the game, you can ignore them.',
      'If a mod or resource pack is mentioned nearby, update it to a version for your pack.',
      'Run an AI analysis for a detailed review.',
    ],
  },
};
