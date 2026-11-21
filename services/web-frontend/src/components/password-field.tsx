'use client';

import { useState } from 'react';

export function PasswordField() {
  const [visible, setVisible] = useState(false);

  return (
    <div className="mumix-password">
      <label htmlFor="customer-password">Kata sandi</label>
      <div className="mumix-password-input">
        <input id="customer-password" name="password" type={visible ? 'text' : 'password'} required
          maxLength={128} autoComplete="current-password" placeholder="Masukkan kata sandi" />
        <button className="quiet" type="button" aria-controls="customer-password" onClick={() => setVisible(!visible)}>
          {visible ? 'Sembunyikan' : 'Lihat'}
        </button>
      </div>
    </div>
  );
}
