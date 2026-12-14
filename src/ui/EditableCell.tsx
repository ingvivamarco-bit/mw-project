import { useEffect, useRef, useState } from 'react';

interface Props {
  value: string;
  display?: React.ReactNode;
  /** Restituisce false se il valore non è valido (la cella resta in modifica). */
  onCommit?: (text: string) => boolean | void;
  className?: string;
  title?: string;
  align?: 'left' | 'right';
}

/** Cella che si modifica con doppio clic, F2 o digitando; Invio conferma, Esc annulla. */
export function EditableCell({ value, display, onCommit, className, title, align }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);

  const start = () => {
    if (!onCommit) return;
    setText(value);
    setInvalid(false);
    setEditing(true);
  };
  const commit = () => {
    if (text !== value && onCommit && onCommit(text) === false) {
      setInvalid(true);
      return;
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <div className={`cell editing ${className ?? ''}`}>
        <input
          ref={ref}
          className={invalid ? 'invalid' : ''}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setInvalid(false);
          }}
          onBlur={() => (invalid ? setEditing(false) : commit())}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      </div>
    );
  }
  return (
    <div
      className={`cell ${onCommit ? 'editable' : 'readonly'} ${className ?? ''}`}
      style={{ textAlign: align }}
      title={title}
      tabIndex={onCommit ? 0 : -1}
      onDoubleClick={start}
      onKeyDown={(e) => {
        if (e.key === 'F2' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          start();
        }
      }}
    >
      {display ?? value}
    </div>
  );
}
