import { act, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import example from "../../examples/pet-adoption.json";
import { defineForm, parseFormConfig } from "../schema";
import {
  FlowField,
  FlowFields,
  FlowForm,
  FlowManagerProvider,
  defineFieldComponents,
  useFlowField,
  useFlowNavigation,
  useFlowReview,
  useSaveDraft,
  useFlowSections,
  useFlowStep,
  type FieldComponentProps,
  type FieldOfType,
  type FieldValue,
  type FileInputProps,
  type NativeInputProps,
} from "./FlowManagerProvider";

const config = parseFormConfig(example);

// A minimal component kit, the kind a user writes once.
function Text({
  field,
  inputProps,
  error,
  errorId,
}: FieldComponentProps<FieldOfType<"text" | "email" | "tel">>) {
  return (
    <div>
      <label htmlFor={inputProps.id}>{field.label}</label>
      <input {...inputProps} />
      {error && <p id={errorId}>{error}</p>}
    </div>
  );
}
function NumberInput({ field, inputProps, error }: FieldComponentProps<FieldOfType<"number">>) {
  return (
    <div>
      <label htmlFor={inputProps.id}>{field.label}</label>
      <input {...inputProps} />
      {error && <p>{error}</p>}
    </div>
  );
}
function Choice({
  field,
  value,
  onChange,
  error,
}: FieldComponentProps<FieldOfType<"radio" | "select">>) {
  return (
    <fieldset>
      <legend>{field.label}</legend>
      {field.options.map((o) => (
        <label key={o.value}>
          <input type="radio" checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
      {error && <p>{error}</p>}
    </fieldset>
  );
}
function Check({
  field,
  value,
  onChange,
  id,
  error,
}: FieldComponentProps<FieldOfType<"checkbox">>) {
  return (
    <div>
      <input
        id={id}
        type="checkbox"
        checked={value === true}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id}>{field.label}</label>
      {error && <p>{error}</p>}
    </div>
  );
}
function TextArea({ field, value, onChange, id }: FieldComponentProps<FieldOfType<"textarea">>) {
  return (
    <div>
      <label htmlFor={id}>{field.label}</label>
      <textarea id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function FilePicker({ field, value, inputProps, error }: FieldComponentProps<FieldOfType<"file">>) {
  return (
    <div>
      <label htmlFor={inputProps.id}>{field.label}</label>
      <input {...inputProps} />
      <output aria-label={`${field.label} files`}>{value?.map((f) => f.name).join(", ")}</output>
      {error && <p>{error}</p>}
    </div>
  );
}

const components = defineFieldComponents({
  text: Text,
  email: Text,
  tel: Text,
  number: NumberInput,
  radio: Choice,
  select: Choice,
  checkbox: Check,
  textarea: TextArea,
  file: FilePicker,
});

function StepTitle() {
  const { step, number } = useFlowStep();
  return (
    <h1>
      {number}. {step.title}
    </h1>
  );
}

function Nav() {
  const { back, canGoBack, isLastStep, status } = useFlowNavigation();
  return (
    <>
      <button type="button" onClick={back} disabled={!canGoBack}>
        Back
      </button>
      <button type="submit">{isLastStep ? "Submit" : "Next"}</button>
      <output>{status}</output>
    </>
  );
}

function Review() {
  const review = useFlowReview();
  return (
    <ul>
      {review
        .flatMap((r) => r.fields)
        .map((f) => (
          <li key={f.id}>
            {f.label}: {f.displayValue}
          </li>
        ))}
    </ul>
  );
}

function App({ onSubmit = vi.fn() }: { onSubmit?: (a: unknown) => unknown }) {
  return (
    <FlowManagerProvider config={config} components={components} onSubmit={onSubmit}>
      <FlowForm>
        <StepTitle />
        <Review />
        <FlowFields />
        <Nav />
      </FlowForm>
    </FlowManagerProvider>
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => act(() => fireEvent.click(screen.getByRole("button", { name })));
const heading = () => screen.getByRole("heading").textContent;
const pick = (input: HTMLElement, ...files: File[]) =>
  fireEvent.change(input, { target: { files } });

describe("FlowManagerProvider", () => {
  it("renders each field with the component registered for its type and walks the flow", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<App onSubmit={onSubmit} />);
    expect(heading()).toBe("1. About you");

    // Validation errors come from the config.
    await click("Next");
    expect(screen.getAllByText("Required")).toHaveLength(3);

    type("Full name", "Ada");
    type("Email address", "ada@example.com");
    type("Age", "30");
    await click("Next");
    expect(heading()).toBe("2. Which pet?");

    fireEvent.click(screen.getByLabelText("Dog"));
    await click("Next");
    expect(heading()).toBe("3. Dog preferences");

    // Conditional field appears only when its rule matches.
    expect(screen.queryByLabelText("How do you plan to handle training?")).toBeNull();
    await click("Back");
    fireEvent.click(screen.getByLabelText("This will be my first pet"));
    await click("Next");
    expect(screen.getByLabelText("How do you plan to handle training?")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Medium (20–50 lb)"));
    type("How many minutes a day can you walk your dog?", "45");
    type("How do you plan to handle training?", "Classes");
    await click("Next");

    fireEvent.click(screen.getByLabelText("House"));
    fireEvent.click(screen.getByLabelText("My home has a fenced yard"));
    // File fields: `multiple` adds to the list (skipping duplicates) and validates on pick.
    const photos = screen.getByLabelText<HTMLInputElement>("Photos of your yard");
    expect(photos.type).toBe("file");
    expect(photos.accept).toBe("image/*");
    expect(photos.multiple).toBe(true);
    const front = new File(["a"], "front.jpg", { type: "image/jpeg" });
    pick(photos, front);
    pick(photos, front, new File(["b"], "back.jpg", { type: "image/jpeg" }));
    expect(screen.getByLabelText("Photos of your yard files").textContent).toBe(
      "front.jpg, back.jpg",
    );
    pick(photos, new File(["c"], "plan.pdf", { type: "application/pdf" }));
    expect(screen.getByText("plan.pdf isn't an allowed file type")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("My home has a fenced yard")); // hides (and drops) them
    fireEvent.click(screen.getByLabelText("Rent"));
    await click("Next");
    expect(heading()).toBe("5. Landlord details");

    // Masked input formats as you type.
    type("Landlord phone", "5550100100");
    expect(screen.getByLabelText<HTMLInputElement>("Landlord phone").value).toBe("(555) 010-0100");
    type("Landlord name", "Bob");
    fireEvent.click(screen.getByLabelText("My lease allows pets"));
    await click("Next");
    expect(screen.getByText("Required")).toBeTruthy(); // the lease upload
    const lease = new File(["%PDF"], "lease.pdf", { type: "application/pdf" });
    // Not `multiple`: a new pick replaces the old one.
    pick(screen.getByLabelText("Copy of your lease"), new File(["x"], "old.pdf"));
    pick(screen.getByLabelText("Copy of your lease"), lease);
    await click("Next");

    expect(heading()).toBe("6. Review and submit");
    expect(screen.getByText("Preferred size: Medium (20–50 lb)")).toBeTruthy();
    expect(screen.getByText("Copy of your lease: lease.pdf")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("I confirm the information above is accurate"));
    await click("Submit");

    expect(document.querySelector("output")?.textContent).toBe("success");
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        petType: "dog",
        landlordPhone: "(555) 010-0100",
        dailyWalkMinutes: 45,
        leaseDocument: [lease],
      }),
    );
    expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty("yardPhotos");
  });

  it("wires a11y attributes and validates on blur", () => {
    render(<App />);
    const email = screen.getByLabelText<HTMLInputElement>("Email address");
    expect(email.required).toBe(true);
    expect(email.placeholder).toBe("you@example.com");
    fireEvent.change(email, { target: { value: "nope" } });
    fireEvent.blur(email);
    expect(screen.getByText("Enter a valid email address")).toBeTruthy();
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe(
      screen.getByText("Enter a valid email address").id,
    );
  });

  it("re-renders only the field that changed", () => {
    const renders: Record<string, number> = {};
    const count = (id: string) => () => (renders[id] = (renders[id] ?? 0) + 1);
    function Field({ id }: { id: string }) {
      const { field, value, setValue } = useFlowField(id);
      return (
        <label>
          {field.label}
          <input value={(value as string) ?? ""} onChange={(e) => setValue(e.target.value)} />
        </label>
      );
    }
    render(
      <FlowManagerProvider config={config} components={components}>
        <Profiler id="fullName" onRender={count("fullName")}>
          <Field id="fullName" />
        </Profiler>
        <Profiler id="email" onRender={count("email")}>
          <Field id="email" />
        </Profiler>
      </FlowManagerProvider>,
    );
    const before = { ...renders };
    type("Full name", "A");
    type("Full name", "Ad");
    expect(renders.fullName).toBe(before.fullName! + 2);
    expect(renders.email).toBe(before.email);
  });

  it("supports per-field component overrides and hand-placed fields", () => {
    function Stars({ field }: FieldComponentProps) {
      return <p>custom {field.id}</p>;
    }
    render(
      <FlowManagerProvider
        config={config}
        components={components}
        fieldComponents={{ email: Stars }}
      >
        <FlowField id="email" />
        <FlowField id="dogSize" />
      </FlowManagerProvider>,
    );
    expect(screen.getByText("custom email")).toBeTruthy();
    expect(screen.queryByText("Preferred size")).toBeNull(); // not on the current step
  });

  it("explains a missing component and hooks used outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <FlowManagerProvider config={config} components={{ text: Text }}>
          <FlowField id="email" />
        </FlowManagerProvider>,
      ),
    ).toThrow(/No component registered for field type "email"/);
    expect(() => render(<StepTitle />)).toThrow(/inside <FlowManagerProvider>/);
    spy.mockRestore();
  });
});

describe("FlowForm accessibility", () => {
  const twoSteps = defineForm({
    id: "two",
    version: 1,
    title: "Two",
    start: "a",
    steps: [
      {
        id: "a",
        title: "Name",
        fields: [
          { id: "nickname", type: "text", label: "Nickname" },
          { id: "name", type: "text", label: "Name", required: true },
        ],
        next: "b",
      },
      {
        id: "b",
        title: "City",
        fields: [{ id: "city", type: "text", label: "City" }],
        next: "$submit",
      },
    ],
  });
  const renderForm = (manageFocus?: boolean) =>
    render(
      <FlowManagerProvider config={twoSteps} components={components}>
        <FlowForm manageFocus={manageFocus}>
          <FlowFields />
          <Nav />
        </FlowForm>
      </FlowManagerProvider>,
    );

  it("focuses the first invalid field, then each new step's first field, and announces steps", async () => {
    renderForm();
    const status = () => document.querySelector("[aria-live]")?.textContent;
    expect(status()).toBe(""); // nothing announced on first render

    await click("Next");
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));

    type("Name", "Ada");
    await click("Next");
    expect(document.activeElement).toBe(screen.getByLabelText("City"));
    expect(status()).toBe("Step 2: City");

    await click("Back");
    expect(document.activeElement).toBe(screen.getByLabelText("Nickname"));
    expect(status()).toBe("Step 1: Name");
  });

  it("can be turned off", async () => {
    renderForm(false);
    await click("Next");
    expect(document.activeElement).toBe(document.body);
    expect(document.querySelector("[aria-live]")).toBeNull();
  });
});

describe("drafts", () => {
  function SaveButton({ onSave }: { onSave: (d: unknown) => unknown }) {
    const { save, isSaving, isDirty, lastSavedAt, error } = useSaveDraft(onSave);
    return (
      <>
        <button type="button" onClick={() => void save()} disabled={isSaving || !isDirty}>
          {isSaving ? "Saving…" : isDirty ? "Save draft" : "Saved"}
        </button>
        <p data-testid="saved">{lastSavedAt ? "has saved" : "never saved"}</p>
        {error instanceof Error ? <p role="alert">{error.message}</p> : null}
      </>
    );
  }

  it("resumes a draft on the step where its answers run out", () => {
    const draft = {
      formId: "pet-adoption",
      version: 1,
      stepId: "dog-details",
      answers: { fullName: "Ada", email: "ada@example.com", age: 30, petType: "cat" },
      omittedFields: [],
      savedAt: new Date().toISOString(),
    };
    render(
      <FlowManagerProvider config={config} components={components} draft={draft}>
        <StepTitle />
        <FlowFields />
      </FlowManagerProvider>,
    );
    expect(heading()).toBe("3. Cat preferences"); // the answers lead to the cat branch now
    expect(screen.queryByText("Required")).toBeNull();
  });

  it("useSaveDraft saves the provider's state from a separate button", async () => {
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(
      <FlowManagerProvider config={config} components={components}>
        <FlowFields />
        <SaveButton onSave={onSave} />
      </FlowManagerProvider>,
    );
    type("Full name", "Ada");
    await click("Save draft");
    expect(screen.getByRole("button", { name: "Saving…" })).toBeTruthy();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        formId: "pet-adoption",
        stepId: "about-you",
        answers: expect.objectContaining({ fullName: "Ada" }),
      }),
    );
    await act(() => {
      finish();
      return Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Saved" })).toBeTruthy();
    expect(screen.getByTestId("saved").textContent).toBe("has saved");

    // Editing makes it dirty again; a failing save surfaces the error.
    type("Full name", "Ada L");
    onSave.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    await click("Save draft");
    expect(screen.getByRole("alert").textContent).toBe("offline");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeTruthy();
  });
});

describe("useFlowSections", () => {
  function SectionNav() {
    const { sections, current, goTo } = useFlowSections();
    return (
      <nav>
        <p data-testid="current">{current?.title}</p>
        {sections.map((s) => (
          <button key={s.id} type="button" disabled={!s.isReachable} onClick={() => goTo(s.id)}>
            {s.number}. {s.title}
            {s.isComplete ? " ✓" : ""}
          </button>
        ))}
      </nav>
    );
  }

  it("lists the route and jumps forward and back", async () => {
    render(
      <FlowManagerProvider
        config={config}
        components={components}
        initialAnswers={{ fullName: "Ada", email: "ada@example.com", age: 30, petType: "cat" }}
      >
        <SectionNav />
      </FlowManagerProvider>,
    );
    const names = () => screen.getAllByRole("button").map((b) => b.textContent);
    expect(names()).toEqual([
      "1. About you ✓",
      "2. Which pet? ✓",
      "3. Cat preferences",
      "4. Your home",
      "5. Review and submit",
    ]);
    expect(screen.getByTestId("current").textContent).toBe("About you");
    expect(screen.getByRole("button", { name: "4. Your home" })).toHaveProperty("disabled", true);

    await click("3. Cat preferences");
    expect(screen.getByTestId("current").textContent).toBe("Cat preferences");
    await click("1. About you ✓");
    expect(screen.getByTestId("current").textContent).toBe("About you");
  });
});

describe("types", () => {
  it("narrows field config, value and inputProps by type", () => {
    expectTypeOf<FieldOfType<"text">["type"]>().toEqualTypeOf<"text">();
    expectTypeOf<FieldOfType<"select">>().toHaveProperty("options");
    expectTypeOf<FieldOfType<"text">>().toHaveProperty("mask");
    expectTypeOf<FieldValue<FieldOfType<"number">>>().toEqualTypeOf<number | undefined>();
    expectTypeOf<FieldValue<FieldOfType<"checkbox">>>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<FieldValue<FieldOfType<"radio">>>().toEqualTypeOf<string | undefined>();
    expectTypeOf<
      FieldComponentProps<FieldOfType<"tel">>["inputProps"]
    >().toEqualTypeOf<NativeInputProps>();
    expectTypeOf<
      FieldComponentProps<FieldOfType<"textarea">>["inputProps"]
    >().toEqualTypeOf<undefined>();
    expectTypeOf<FieldValue<FieldOfType<"file">>>().toEqualTypeOf<File[] | undefined>();
    expectTypeOf<
      FieldComponentProps<FieldOfType<"file">>["inputProps"]
    >().toEqualTypeOf<FileInputProps>();
    expectTypeOf<FieldOfType<"file">>().toHaveProperty("accept");
  });
});
