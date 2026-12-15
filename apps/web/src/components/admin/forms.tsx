import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { FormField } from '@/components/ui/form-field';
import { Input, Textarea } from '@/components/ui/input';
import { SettingRow } from '@/components/ui/setting-row';
import { Switch } from '@/components/ui/switch';
import { field } from '@/design/system';

/** Local copy of a record being edited; `dirty` compares with the saved one. */
export function useDraft<T extends object>(saved: T) {
  const [draft, setDraft] = useState<T>(saved);
  const key = JSON.stringify(saved);
  // Reload when the saved record changes (after a save or a refetch).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(saved), [key]);
  const set = useCallback(
    <K extends keyof T>(k: K, v: T[K]) => setDraft((d) => ({ ...d, [k]: v })),
    [],
  );
  const dirty = useMemo(() => JSON.stringify(draft) !== key, [draft, key]);
  return { draft, set, setDraft, dirty, reset: () => setDraft(saved) };
}

type Common = { id: string; label: string; error?: string; hint?: string; disabled?: boolean };

export function TextField({
  value,
  onChange,
  type = 'text',
  placeholder,
  autoFocus,
  disabled,
  ...f
}: Common & {
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'email' | 'date' | 'url' | 'password' | 'tel';
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <FormField {...f}>
      <Input
        id={f.id}
        type={type}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={!!f.error}
        aria-describedby={f.error ? `${f.id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
}

export function NumberField({
  value,
  onChange,
  min,
  max,
  disabled,
  ...f
}: Common & {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
}) {
  return (
    <FormField {...f}>
      <Input
        id={f.id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value ?? ''}
        disabled={disabled}
        aria-invalid={!!f.error}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    </FormField>
  );
}

export function AreaField({
  value,
  onChange,
  disabled,
  ...f
}: Common & { value: string; onChange: (v: string) => void }) {
  return (
    <FormField {...f}>
      <Textarea
        id={f.id}
        value={value}
        rows={3}
        disabled={disabled}
        aria-invalid={!!f.error}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
}

export function SelectField({
  value,
  onChange,
  children,
  disabled,
  ...f
}: Common & { value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <FormField {...f}>
      <select
        id={f.id}
        className={field}
        value={value}
        disabled={disabled}
        aria-invalid={!!f.error}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </FormField>
  );
}

export function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SettingRow id={id} label={label} description={description}>
      <Switch
        aria-labelledby={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </SettingRow>
  );
}

/** Two columns of fields on wide screens. */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}
