import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  detail?: string;
}

/** Короткое уведомление после каждого действия: что произошло и что изменилось в модели. */
export function Toast({ message, onClose }: { message: ToastMessage | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 4500);
    return () => clearTimeout(t);
  }, [message, onClose]);

  if (!message) return null;
  return (
    <div className="toast" role="status" key={message.id}>
      <strong>{message.text}</strong>
      {message.detail && <span>{message.detail}</span>}
    </div>
  );
}
