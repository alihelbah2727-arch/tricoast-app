import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';

// Displays and accepts mm/dd/yyyy but stores as yyyy-mm-dd
function toDisplay(isoVal) {
  if (!isoVal) return '';
  const parts = isoVal.split('-');
  if (parts.length === 3) return `${parts[1]}/${parts[2]}/${parts[0]}`;
  return isoVal;
}

function toISO(display) {
  const parts = display.split('/');
  if (parts.length === 3 && parts[2].length === 4) return `${parts[2]}-${parts[0].padStart(2,'0')}-${parts[1].padStart(2,'0')}`;
  return '';
}

function maskInput(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i === 2 || i === 4) out += '/';
    out += digits[i];
  }
  return out;
}

export default function DateInput({ value, onChange, className, placeholder = 'MM/DD/YYYY' }) {
  const [display, setDisplay] = useState(toDisplay(value));

  useEffect(() => {
    setDisplay(toDisplay(value));
  }, [value]);

  const handleChange = (e) => {
    const masked = maskInput(e.target.value);
    setDisplay(masked);
    if (masked.length === 10) {
      const iso = toISO(masked);
      if (iso) onChange(iso);
    } else if (masked === '') {
      onChange('');
    }
  };

  return (
    <Input
      value={display}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      maxLength={10}
    />
  );
}