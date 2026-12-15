import { useState, type KeyboardEvent } from 'react';
import { CircleAlert, ClipboardPaste, FileText, Sparkles } from 'lucide-react';
import { pluralize } from '../lib/format';
import { Modal } from './Modal';

interface PasteModalProps {
  onClose: () => void;
  onAnalyze: (text: string, fileName: string) => boolean;
}

export function PasteModal({ onClose, onAnalyze }: PasteModalProps) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [clipboardBusy, setClipboardBusy] = useState(false);

  const lineCount = text ? text.split(/\r\n|\r|\n/).length : 0;
  const canAnalyze = text.trim().length > 0;

  const handleSubmit = () => {
    if (!canAnalyze) return;
    const name = fileName.trim() || 'Вставленный лог.log';
    if (onAnalyze(text, name)) onClose();
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

  const pasteFromClipboard = async () => {
    setClipboardError(null);
    setClipboardBusy(true);
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        throw new Error('unavailable');
      }
      const value = await navigator.clipboard.readText();
      if (!value.trim()) {
        setClipboardError('В буфере обмена нет текста.');
        return;
      }
      setText((prev) => (prev.trim() ? `${prev.replace(/\s+$/, '')}\n${value}` : value));
    } catch {
      setClipboardError('Не удалось прочитать буфер обмена. Нажмите в поле ниже и вставьте текст через Ctrl+V.');
    } finally {
      setClipboardBusy(false);
    }
  };

  const footer = (
    <>
      <span className="modal-foot-hint">Ctrl + Enter — анализировать</span>
      <div className="modal-foot-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Отмена
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={!canAnalyze}
          data-testid="paste-submit"
        >
          <Sparkles size={17} aria-hidden="true" />
          Анализировать
        </button>
      </div>
    </>
  );

  return (
    <Modal
      title="Вставить текст лога"
      subtitle="Скопируйте содержимое latest.log или краш-репорта и вставьте его сюда."
      onClose={onClose}
      footer={footer}
      size="lg"
      testId="paste-modal"
    >
      <div className="paste-form">
        <div className="field">
          <div className="field-label-row">
            <label className="field-label" htmlFor="paste-filename">
              Название файла
              <span className="field-optional">необязательно</span>
            </label>
            <button
              type="button"
              className="field-link field-link-btn"
              onClick={() => void pasteFromClipboard()}
              disabled={clipboardBusy}
            >
              <ClipboardPaste size={13} aria-hidden="true" />
              {clipboardBusy ? 'Читаю буфер…' : 'Вставить из буфера'}
            </button>
          </div>
          <div className="input-wrap">
            <span className="input-prefix" aria-hidden="true">
              <FileText size={16} />
            </span>
            <input
              id="paste-filename"
              className="input input-with-prefix"
              type="text"
              value={fileName}
              onChange={(event) => setFileName(event.target.value)}
              placeholder="Вставленный лог.log"
              autoComplete="off"
              spellCheck={false}
              maxLength={120}
            />
          </div>
        </div>

        <div className="field">
          <div className="field-label-row">
            <label className="field-label" htmlFor="paste-text">
              Текст лога
              <span className="field-req" title="Обязательное поле">
                *
              </span>
            </label>
            <span className="field-note">до 8 МБ</span>
          </div>
          <textarea
            id="paste-text"
            className="paste-textarea mono"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setClipboardError(null);
            }}
            onKeyDown={handleTextareaKeyDown}
            placeholder={'[12:41:04] [main/ERROR] java.lang.UnsupportedClassVersionError: …\n[12:41:04] [main/INFO] Minecraft crashed before the game could start.'}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            data-autofocus
            data-testid="paste-textarea"
            aria-describedby="paste-meta"
          />
          {clipboardError ? (
            <p className="field-error" role="alert">
              <CircleAlert size={14} aria-hidden="true" />
              {clipboardError}
            </p>
          ) : null}
          <div className="paste-meta" id="paste-meta" data-testid="paste-meta">
            {pluralize(lineCount, ['строка', 'строки', 'строк'])}
            <span className="meta-sep" aria-hidden="true">
              ·
            </span>
            {pluralize(text.length, ['символ', 'символа', 'символов'])}
          </div>
        </div>
      </div>
    </Modal>
  );
}
