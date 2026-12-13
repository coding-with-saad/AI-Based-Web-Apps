import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "./Input";
import type { InputProps } from "./Input";

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  toggleLabel?: string;
}

export function PasswordInput({
  className,
  disabled,
  toggleLabel = "password",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        disabled={disabled}
        type={visible ? "text" : "password"}
        className={className ? `${className} pr-11` : "pr-11"}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-control text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={`${visible ? "Hide" : "Show"} ${toggleLabel}`}
        aria-pressed={visible}
      >
        {visible ? (
          <EyeOff aria-hidden="true" className="size-4" />
        ) : (
          <Eye aria-hidden="true" className="size-4" />
        )}
      </button>
    </div>
  );
}
