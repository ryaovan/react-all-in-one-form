import { FileIcon, ImageIcon, Upload, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  defineFieldComponents,
  formatFileSize,
  type FieldComponentProps,
  type FieldOfType,
} from "react-all-in-one-form";
import { Button } from "@/components/ui/button";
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

// File inputs can't be styled or controlled, so keep the native one visually hidden
// (still focusable) and render the chosen files from `value`.
function FileUpload(props: FieldComponentProps<FieldOfType<"file">>) {
  const { field, value = [], onChange, inputProps, error } = props;
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // Dropped files go through the input too, so they get the same handling as picked ones.
  const drop = (files: FileList) => {
    const el = input.current;
    if (!el) return;
    el.files = files;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return (
    <Shell {...props}>
      <label
        htmlFor={props.id}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          drop(e.dataTransfer.files);
        }}
        data-dragging={dragging || undefined}
        aria-invalid={Boolean(error) || undefined}
        className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-input bg-input/20 px-4 py-6 text-center text-sm transition-colors outline-none hover:border-ring/60 hover:bg-input/40 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50 aria-invalid:border-destructive data-dragging:border-ring data-dragging:bg-primary/10"
      >
        <Upload className="mb-1 size-5 text-muted-foreground" />
        <span>
          <span className="font-medium text-primary">
            Choose {field.multiple ? "files" : "a file"}
          </span>{" "}
          <span className="text-muted-foreground">
            or drag {field.multiple ? "them" : "it"} here
          </span>
        </span>
        {field.accept && (
          <span className="font-mono text-xs text-muted-foreground">{field.accept}</span>
        )}
        <input ref={input} {...inputProps} className="sr-only" />
      </label>
      {value.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {value.map((file) => (
            <li
              key={`${file.name}:${file.size}:${file.lastModified}`}
              className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-sm text-foreground"
            >
              {file.type.startsWith("image/") ? (
                <ImageIcon className="size-4 shrink-0 text-atom-purple" />
              ) : (
                <FileIcon className="size-4 shrink-0 text-atom-cyan" />
              )}
              <span className="flex-1 truncate">{file.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatFileSize(file.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  const rest = value.filter((f) => f !== file);
                  onChange(rest.length > 0 ? rest : undefined);
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Shell>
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
  file: FileUpload,
});
