'use client';

import { useId, useState } from 'react';
import { Icon } from '@/components/ui/Icon';

export function Input({
  value,
  onChange,
  placeholder,
  label,
  hint,
  error,
  icon,
  type = 'text',
  disabled = false,
  required = false,
  className = '',
  inputClassName = '',
  id,
  ...props
}) {
  const autoId = useId();
  const inputId = id || autoId;
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const effectiveType = isPassword && revealed ? 'text' : type;

  return (
    <div className={`space-y-1.5 ${className || 'w-full'}`}>
      {label && (
        <label htmlFor={inputId} className="block text-[14px] font-medium text-[#1E2130]">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9AA0AE]">
            <Icon name={icon} size={17} />
          </span>
        )}
        <input
          id={inputId}
          type={effectiveType}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-invalid={error ? 'true' : undefined}
          className={`w-full h-11 bg-white text-[#10131F] text-[14.5px] rounded-lg border px-3 placeholder:text-[#A3A7B1] transition-[border-color,box-shadow] duration-150 focus:outline-none disabled:bg-[#F9FAFB] disabled:text-[#9AA0AE] disabled:cursor-not-allowed ${
            error
              ? 'border-[#EC4B67] focus:shadow-[0_0_0_3px_rgba(236,75,103,0.15)]'
              : 'border-[#E4E7EC] hover:border-[#C9CED6] focus:border-[#0866FF] focus:shadow-[0_0_0_3px_rgba(8,102,255,0.12)]'
          } ${icon ? 'pl-10' : ''} ${isPassword ? 'pr-10' : ''} ${inputClassName}`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded-md text-[#9AA0AE] hover:text-[#10131F] hover:bg-[#F6F7F9] cursor-pointer"
            aria-label={revealed ? 'Hide password' : 'Show password'}
            tabIndex={-1}
          >
            <Icon name={revealed ? 'eyeOff' : 'eye'} size={16} />
          </button>
        )}
      </div>
      {error ? (
        <p className="text-[12.5px] text-[#EC4B67]">{error}</p>
      ) : hint ? (
        <p className="text-[12.5px] text-[#9AA0AE]">{hint}</p>
      ) : null}
    </div>
  );
}

export default Input;
