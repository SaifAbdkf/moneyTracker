import { useEffect, useRef, useState } from 'react';

const MAX_NOTE_LENGTH = 500; // mirrors the server limit

/**
 * Note line under a description. Renders nothing when there's no note and it isn't being
 * edited, so rows without notes keep their height. Enter/blur saves, Escape cancels.
 */
export function NoteEditor({
  note,
  editing,
  onEdit,
  onDone,
  onSave,
}: {
  note: string | undefined;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  onSave: (note: string | null) => void;
}) {
  const [value, setValue] = useState(note ?? '');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setValue(note ?? '');
      input.current?.focus();
    }
  }, [editing, note]);

  const commit = () => {
    onDone();
    const next = value.trim();
    if (next !== (note ?? '')) onSave(next || null);
  };

  if (editing) {
    return (
      <input
        ref={input}
        className="control note-input"
        value={value}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="What was this? (Enter to save, Esc to cancel)"
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') onDone();
        }}
      />
    );
  }

  return note ? (
    <button className="note" onClick={onEdit} title="Edit note">
      📝 {note}
    </button>
  ) : null;
}
