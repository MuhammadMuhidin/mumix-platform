'use client';

import { useId, useRef, type RefObject, type SubmitEvent } from 'react';

export function useConfirmation() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const callback = useRef<(() => void) | null>(null);
  const confirmed = useRef(false);

  function open(action: () => void) {
    if (!dialogRef.current || dialogRef.current.open) return;
    callback.current = action;
    dialogRef.current.showModal();
  }

  function confirmSubmit(event: SubmitEvent<HTMLFormElement>) {
    if (confirmed.current) return;
    event.preventDefault();
    const form = event.currentTarget;
    const { submitter } = event.nativeEvent;
    open(() => {
      confirmed.current = true;
      try {
        form.requestSubmit(submitter ?? undefined);
      } finally {
        confirmed.current = false;
      }
    });
  }

  return {
    open,
    confirmSubmit,
    dialogProps: {
      dialogRef,
      onClose: () => { callback.current = null; },
      onConfirm: () => {
        const action = callback.current;
        callback.current = null;
        dialogRef.current?.close();
        action?.();
      },
    },
  };
}

export function ConfirmationDialog({ dialogRef, message, label, onClose, onConfirm }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  message: string;
  label: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const id = useId();

  return (
    <dialog ref={dialogRef} className="mumix-dialog" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`} onClose={onClose}>
      <h2 id={`${id}-title`}>Konfirmasi tindakan</h2>
      <p id={`${id}-message`}>{message}</p>
      <div className="actions">
        <button type="button" className="quiet" autoFocus onClick={() => dialogRef.current?.close()}>Batal</button>
        <button type="button" onClick={onConfirm}>{label}</button>
      </div>
    </dialog>
  );
}
