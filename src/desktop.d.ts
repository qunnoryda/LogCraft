export {};

declare global {
  interface LogCraftAiChatEvent {
    type: 'delta' | 'done' | 'error';
    text?: string;
    message?: string;
  }

  type LogCraftModelsResult =
    | { ok: true; models: string[] }
    | { ok: false; status?: number; message: string };
}
