import type { ReactNode } from "react";
import {
  defineFieldComponents,
  type FieldComponentProps,
  type FieldOfType,
} from "react-all-in-one-form";
import { Checkbox as CheckboxControl } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup as RadioGroupControl, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select as SelectControl,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

/**
 * The only form UI you write: one component per field type, here built on shadcn/ui
 * (Base UI primitives). FlowManagerProvider picks the right one for each field in the
 * config and hands it value, onChange, error, ids, …
 */

type ShellProps = Pick<FieldComponentProps, "field" | "id" | "error" | "errorId" | "required"> & {
  children: ReactNode;
};

function Shell({ field, id, error, errorId, required, children }: ShellProps) {
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>
        {field.label}
        {required && <span className="text-atom-red">*</span>}
      </FieldLabel>
      {children}
      {field.description && <FieldDescription>{field.description}</FieldDescription>}
      <FieldError id={errorId}>{error}</FieldError>
    </Field>
  );
}

// text, email, tel and number get `inputProps`: value, onChange, masking, a11y, all wired.
function TextInput(props: FieldComponentProps<FieldOfType<"text" | "email" | "tel" | "number">>) {
  return (
    <Shell {...props}>
      <Input {...props.inputProps} />
    </Shell>
  );
}

function TextArea(props: FieldComponentProps<FieldOfType<"textarea">>) {
  const { field, value, onChange, onBlur, id, error, errorId, required } = props;
  return (
    <Shell {...props}>
      <Textarea
        id={id}
        rows={3}
        placeholder={field.placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
    </Shell>
  );
}

function Select(props: FieldComponentProps<FieldOfType<"select">>) {
  const { field, value, onChange, id, error } = props;
  return (
    <Shell {...props}>
      <SelectControl
        items={field.options}
        value={value ?? null}
        onValueChange={(v: string | null) => onChange(v ?? undefined)}
      >
        <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
          <SelectValue placeholder={field.placeholder ?? "Choose…"} />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </SelectControl>
    </Shell>
  );
}

function RadioGroup(props: FieldComponentProps<FieldOfType<"radio">>) {
  const { field, value, onChange, id, error } = props;
  return (
    <Shell {...props}>
      <RadioGroupControl
        id={id}
        value={value ?? null}
        onValueChange={(v) => onChange(v as string)}
        aria-invalid={Boolean(error)}
      >
        {field.options.map((o) => (
          <Field key={o.value} orientation="horizontal">
            <RadioGroupItem value={o.value} id={`${id}-${o.value}`} />
            <FieldLabel htmlFor={`${id}-${o.value}`} className="font-normal">
              {o.label}
            </FieldLabel>
          </Field>
        ))}
      </RadioGroupControl>
    </Shell>
  );
}

function Checkbox({
  field,
  value,
  onChange,
  id,
  required,
  error,
  errorId,
}: FieldComponentProps<FieldOfType<"checkbox">>) {
  return (
    <Field data-invalid={Boolean(error)}>
      <Field orientation="horizontal">
        <CheckboxControl
          id={id}
          checked={value === true}
          onCheckedChange={(checked) => onChange(checked)}
          aria-invalid={Boolean(error)}
        />
        <FieldLabel htmlFor={id} className="font-normal">
          {field.label}
          {required && <span className="text-atom-red">*</span>}
        </FieldLabel>
      </Field>
      <FieldError id={errorId}>{error}</FieldError>
    </Field>
  );
}

export const components = defineFieldComponents({
  text: TextInput,
  email: TextInput,
  tel: TextInput,
  number: TextInput,
  textarea: TextArea,
  select: Select,
  radio: RadioGroup,
  checkbox: Checkbox,
});
