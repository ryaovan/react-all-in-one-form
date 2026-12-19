import type { ReactNode } from "react";
import {
  defineFieldComponents,
  type FieldComponentProps,
  type FieldOfType,
} from "react-all-in-one-form";

/**
 * The only form UI you write: one component per field type. FlowManagerProvider picks
 * the right one for each field in the config and hands it value, onChange, error, …
 */

function Shell({
  id,
  label,
  required,
  error,
  errorId,
  children,
}: {
  id: string;
  label: string;
  required: boolean;
  error?: string;
  errorId: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
      {error && (
        <p className="error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

// text, email, tel and number get `inputProps`: value, onChange, masking, a11y, all wired.
function TextInput(props: FieldComponentProps<FieldOfType<"text" | "email" | "tel" | "number">>) {
  return (
    <Shell {...props} label={props.field.label}>
      <input {...props.inputProps} />
    </Shell>
  );
}

function TextArea({
  field,
  value,
  onChange,
  onBlur,
  ...rest
}: FieldComponentProps<FieldOfType<"textarea">>) {
  return (
    <Shell {...rest} label={field.label}>
      <textarea
        id={rest.id}
        rows={3}
        placeholder={field.placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
    </Shell>
  );
}

function Select({
  field,
  value,
  onChange,
  onBlur,
  ...rest
}: FieldComponentProps<FieldOfType<"select">>) {
  return (
    <Shell {...rest} label={field.label}>
      <select
        id={rest.id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      >
        <option value="" disabled>
          {field.placeholder ?? "Choose…"}
        </option>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Shell>
  );
}

function RadioGroup({
  field,
  value,
  onChange,
  ...rest
}: FieldComponentProps<FieldOfType<"radio">>) {
  return (
    <Shell {...rest} label={field.label}>
      <div className="radios" role="radiogroup" aria-labelledby={rest.id}>
        {field.options.map((o) => (
          <label key={o.value} className="check">
            <input
              type="radio"
              name={field.id}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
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
    <div className="field">
      <label className="check">
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>
          {field.label}
          {required && <span className="req"> *</span>}
        </span>
      </label>
      {error && (
        <p className="error" id={errorId}>
          {error}
        </p>
      )}
    </div>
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
