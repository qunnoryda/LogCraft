import javaVersionLog from '../../examples/latest-java-version.log?raw';
import missingDependencyLog from '../../examples/latest-missing-dependency.log?raw';
import outOfMemoryLog from '../../examples/crash-out-of-memory.txt?raw';
import openGlLog from '../../examples/latest-opengl-error.log?raw';

export interface SampleLog {
  id: string;
  title: string;
  subject: string;
  fileName: string;
  log: string;
}

export const SAMPLE_LOGS: SampleLog[] = [
  {
    id: 'java-version',
    title: 'Не та Java',
    subject: 'Fabric · Java 17 вместо 21',
    fileName: 'latest-java-version.log',
    log: javaVersionLog,
  },
  {
    id: 'missing-dependency',
    title: 'Конфликт модов',
    subject: 'Fabric · не хватает Sodium',
    fileName: 'latest-missing-dependency.log',
    log: missingDependencyLog,
  },
  {
    id: 'out-of-memory',
    title: 'Нехватка памяти',
    subject: 'Forge · OutOfMemoryError',
    fileName: 'crash-out-of-memory.txt',
    log: outOfMemoryLog,
  },
  {
    id: 'opengl',
    title: 'Драйвер OpenGL',
    subject: 'Vanilla · GLFW 65542',
    fileName: 'latest-opengl-error.log',
    log: openGlLog,
  },
];
