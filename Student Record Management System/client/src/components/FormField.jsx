import { Form } from 'react-bootstrap';

/**
 * Reusable controlled form field (input, select or textarea) with a label,
 * required indicator, hint and validation message. Used by StudentForm so all
 * fields share the same markup and accessibility attributes.
 */
function FormField({ field, value, error, onChange, onBlur, options = [] }) {
  const id = `student-${field.name}`;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? errorId : field.hint ? hintId : undefined;

  const sharedProps = {
    id,
    name: field.name,
    value,
    onChange,
    onBlur,
    required: true,
    'aria-required': true,
    'aria-invalid': Boolean(error),
    'aria-describedby': describedBy,
    isInvalid: Boolean(error),
  };

  let control;

  if (field.as === 'select') {
    control = (
      <Form.Select {...sharedProps}>
        <option value="" disabled>
          {field.placeholder}
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Form.Select>
    );
  } else if (field.as === 'textarea') {
    control = (
      <Form.Control
        {...sharedProps}
        as="textarea"
        rows={field.rows || 3}
        placeholder={field.placeholder}
        maxLength={field.maxLength}
      />
    );
  } else {
    control = (
      <Form.Control
        {...sharedProps}
        type={field.type || 'text'}
        placeholder={field.placeholder}
        maxLength={field.maxLength}
        autoComplete={field.autoComplete}
      />
    );
  }

  return (
    <div className="form-field">
      <Form.Label htmlFor={id} className="form-label">
        {field.label}
        <span className="required-mark" aria-hidden="true">
          {' '}
          *
        </span>
      </Form.Label>

      {control}

      {field.hint && !error && (
        <div id={hintId} className="form-hint">
          {field.hint}
        </div>
      )}

      {error && (
        <div id={errorId} className="invalid-feedback d-block" role="alert">
          <i className="bi bi-exclamation-circle me-1" aria-hidden="true" />
          {error}
        </div>
      )}
    </div>
  );
}

export default FormField;
