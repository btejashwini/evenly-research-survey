import type { Answers, AnswerValue, Field } from '../survey/spec';
import { resolveField, toggleMulti } from '../survey/logic';

interface Props {
  field: Field;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue | undefined) => void;
  /** Main question: labelled by the screen heading instead of its own legend. */
  headingId?: string;
  error?: string;
  /** All answers, so a field can follow another answer (contact details follow the contact method). */
  answers?: Answers;
}

export default function FieldInput({ field, value, onChange, headingId, error, answers = {} }: Props) {
  const variant = field.variants ? resolveField(field, answers) : null;
  const labelText = variant ? variant.label : field.label;
  const isMain = Boolean(headingId);
  const labelId = headingId ?? `${field.id}-label`;
  const errorId = `${field.id}-error`;
  const optionalTag = !field.required ? <span className="tag">Optional</span> : null;

  const label = isMain ? null : (
    <p className="sub-label" id={labelId}>
      {labelText} {optionalTag}
    </p>
  );

  let control: JSX.Element;

  if (field.type === 'single') {
    const selected = typeof value === 'string' ? value : '';
    control = (
      <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? errorId : undefined}>
        {field.options!.map((opt, i) => (
          <label key={opt} className={`option${selected === opt ? ' selected' : ''}`}>
            <input
              type="radio"
              name={field.id}
              value={opt}
              checked={selected === opt}
              onChange={() => onChange(opt)}
              data-testid={`${field.id}-${i}`}
            />
            <span>{opt}</span>
          </label>
        ))}
        {!field.required && selected && (
          <button type="button" className="link-button" onClick={() => onChange(undefined)}>
            Clear answer
          </button>
        )}
      </div>
    );
  } else if (field.type === 'multi') {
    const selected = Array.isArray(value) ? value : [];
    control = (
      <div role="group" aria-labelledby={labelId} aria-describedby={error ? errorId : undefined}>
        {field.options!.map((opt, i) => (
          <label key={opt} className={`option${selected.includes(opt) ? ' selected' : ''}`}>
            <input
              type="checkbox"
              name={field.id}
              value={opt}
              checked={selected.includes(opt)}
              onChange={() => onChange(toggleMulti(selected, opt, field.exclusiveOption))}
              data-testid={`${field.id}-${i}`}
            />
            <span>{opt}</span>
          </label>
        ))}
      </div>
    );
  } else if (field.type === 'select') {
    control = (
      <select
        id={field.id}
        value={typeof value === 'string' ? value : ''}
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        data-testid={field.id}
      >
        <option value="">Select an option</option>
        {field.options!.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'longText') {
    control = (
      <textarea
        id={field.id}
        rows={4}
        maxLength={2000}
        autoComplete="off"
        value={typeof value === 'string' ? value : ''}
        aria-labelledby={labelId}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type your answer here"
        data-testid={field.id}
      />
    );
  } else {
    control = (
      <input
        id={field.id}
        type={variant?.inputType ?? 'text'}
        inputMode={variant?.inputMode}
        maxLength={200}
        autoComplete="off"
        value={typeof value === 'string' ? value : ''}
        aria-labelledby={labelId}
        onChange={(e) => onChange(e.target.value)}
        placeholder={variant?.placeholder ?? field.placeholder}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        autoCapitalize="off"
        spellCheck={false}
        data-testid={field.id}
      />
    );
  }

  return (
    <div className={`field${isMain ? ' field-main' : ' field-sub'}`}>
      {label}
      {control}
      {error && (
        <p className="error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
