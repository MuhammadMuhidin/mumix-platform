'use client';

import { useActionState, type ReactNode } from 'react';
import type { FormState } from '@/lib/forms';

export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;

export function ActionForm({ action, children, label, confirmation }: {
  action: FormAction;
  children?: ReactNode;
  label: string;
  confirmation?: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} onSubmit={(event) => {
      if (confirmation && !window.confirm(confirmation)) event.preventDefault();
    }}>
      <fieldset disabled={pending}>
        {children}
        <button type="submit">{pending ? 'Memproses…' : label}</button>
      </fieldset>
      {state.error && <p role="alert" className="error-text">{state.error}</p>}
      {state.success && <p role="status" className="success-text">{state.success}</p>}
    </form>
  );
}
