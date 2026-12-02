"use client";

import { useState } from "react";

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.2 12s3.6-6.5 9.8-6.5S21.8 12 21.8 12s-3.6 6.5-9.8 6.5S2.2 12 2.2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9.9 5.7A10.6 10.6 0 0 1 12 5.5c6.2 0 9.8 6.5 9.8 6.5a17.6 17.6 0 0 1-3.4 4.2" />
      <path d="M6.5 7.1A17.9 17.9 0 0 0 2.2 12s3.6 6.5 9.8 6.5a10.4 10.4 0 0 0 4.3-.9" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

export type PasswordInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: "current-password" | "new-password";
  required?: boolean;
  minLength?: number;
  /** Small line under the field (e.g. "At least 6 characters"). */
  hint?: string | null;
  /** Red message under the field; also tints the border. */
  error?: string | null;
};

/**
 * Password field with a show/hide eye button.
 *
 * The button is `type="button"` on purpose: inside a <form> a bare button would
 * submit it. It keeps focus so keyboard and screen-reader users can toggle it,
 * and swaps `type` between password/text rather than duplicating the input, so
 * password managers still see one field with one name.
 */
export default function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder = "••••••••",
  autoComplete = "current-password",
  required = true,
  minLength,
  hint,
  error,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-[#3d5c44]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          required={required}
          minLength={minLength}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`input-warm has-suffix ${error ? "is-invalid" : ""}`}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? `${id}-help` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={id}
          aria-pressed={visible}
          title={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#5c7863] transition hover:bg-[#dcfce7] hover:text-[#16331f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#16a34a]/40"
        >
          <EyeIcon open={visible} />
        </button>
      </div>
      {(hint || error) && (
        <p
          id={`${id}-help`}
          className={`mt-1.5 text-xs ${error ? "font-semibold text-red-600" : "text-[#94a896]"}`}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}
