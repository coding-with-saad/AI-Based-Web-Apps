import { useRef, useState } from 'react';
import { Button, Col, Form, Row } from 'react-bootstrap';
import FormField from './FormField.jsx';
import NoticeAlert from './NoticeAlert.jsx';
import { DEPARTMENTS, EMPTY_STUDENT_FORM, SECTIONS, SEMESTERS } from '../utils/constants.js';
import {
  normalizeStudentValues,
  validateField,
  validateStudentForm,
} from '../utils/validators.js';

// Layout and input configuration for the eight student fields.
// Field names are identical to the backend Mongoose schema.
const FIELD_CONFIG = [
  {
    name: 'studentName',
    label: 'Student Name',
    type: 'text',
    placeholder: 'e.g. Ali Hassan',
    autoComplete: 'name',
    maxLength: 100,
    md: 6,
  },
  {
    name: 'rollNumber',
    label: 'Roll Number',
    type: 'text',
    placeholder: 'e.g. FA22-BCS-001',
    maxLength: 30,
    md: 6,
    hint: 'Letters, numbers and hyphens only. Saved in uppercase.',
  },
  {
    name: 'email',
    label: 'Email Address',
    type: 'email',
    placeholder: 'e.g. ali.hassan@example.com',
    autoComplete: 'email',
    maxLength: 254,
    md: 6,
  },
  {
    name: 'contactNumber',
    label: 'Contact Number',
    type: 'tel',
    placeholder: 'e.g. 0300-1234567',
    autoComplete: 'tel',
    maxLength: 20,
    md: 6,
  },
  {
    name: 'department',
    label: 'Department',
    as: 'select',
    placeholder: 'Select department',
    md: 4,
  },
  {
    name: 'semester',
    label: 'Semester',
    as: 'select',
    placeholder: 'Select semester',
    md: 4,
  },
  {
    name: 'section',
    label: 'Section',
    as: 'select',
    placeholder: 'Select section',
    md: 4,
  },
  {
    name: 'address',
    label: 'Address',
    as: 'textarea',
    rows: 3,
    placeholder: 'House / street / area / city',
    maxLength: 300,
    md: 12,
  },
];

/**
 * Build select options for a field. When editing an existing record, a value
 * that is not in the standard list is added so it is never hidden.
 */
function buildOptions(fieldName, currentValue) {
  if (fieldName === 'department') {
    const options = DEPARTMENTS.map((department) => ({ value: department, label: department }));
    if (currentValue && !DEPARTMENTS.includes(currentValue)) {
      options.push({ value: currentValue, label: currentValue });
    }
    return options;
  }

  if (fieldName === 'semester') {
    return SEMESTERS.map((semester) => ({ value: String(semester), label: `Semester ${semester}` }));
  }

  if (fieldName === 'section') {
    const options = SECTIONS.map((section) => ({ value: section, label: `Section ${section}` }));
    if (currentValue && !SECTIONS.includes(currentValue)) {
      options.push({ value: currentValue, label: `Section ${currentValue}` });
    }
    return options;
  }

  return [];
}

/**
 * Controlled student form used by both Add Student and Update Student.
 *
 * Props:
 * - mode: "add" or "edit"
 * - initialValues: form values to start with (existing student when editing)
 * - submitLabel: text of the primary button
 * - onSubmit: async function called with cleaned values after validation passes.
 *   It can return { fieldErrors: { rollNumber: "..." } } to show errors reported
 *   by the server under the matching fields.
 * - onCancel: closes the edit form (Cancel button)
 * - onReset: clears any parent notice when the form is reset
 * - notice: optional { variant, message } shown above the fields
 */
function StudentForm({
  mode = 'add',
  initialValues = EMPTY_STUDENT_FORM,
  submitLabel = mode === 'edit' ? 'Update Student' : 'Add Student',
  onSubmit,
  onCancel,
  onReset,
  notice = null,
}) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Ref guard prevents a second submit before React re-renders the disabled button.
  const submitLockRef = useRef(false);

  const isDirty = Object.keys(EMPTY_STUDENT_FORM).some(
    (field) => values[field] !== initialValues[field]
  );

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((previous) => ({ ...previous, [name]: value }));

    // After a field has been touched once (or has an error, including one
    // reported by the server), re-validate it as the user types.
    if (touched[name] || errors[name]) {
      setErrors((previous) => ({ ...previous, [name]: validateField(name, value) }));
    }
  };

  const handleBlur = (event) => {
    const { name, value } = event.target;
    setTouched((previous) => ({ ...previous, [name]: true }));
    setErrors((previous) => ({ ...previous, [name]: validateField(name, value) }));
  };

  const focusField = (fieldName) => {
    document.getElementById(`student-${fieldName}`)?.focus();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLockRef.current) return;

    const nextErrors = validateStudentForm(values);
    setErrors(nextErrors);

    const allTouched = {};
    for (const field of Object.keys(EMPTY_STUDENT_FORM)) allTouched[field] = true;
    setTouched(allTouched);

    const firstInvalidField = Object.keys(nextErrors)[0];
    if (firstInvalidField) {
      focusField(firstInvalidField);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const result = await onSubmit(normalizeStudentValues(values));
      const serverFieldErrors = result && result.fieldErrors ? result.fieldErrors : null;

      if (serverFieldErrors && Object.keys(serverFieldErrors).length > 0) {
        setErrors(serverFieldErrors);
        focusField(Object.keys(serverFieldErrors)[0]);
      }
    } catch (submitError) {
      // onSubmit handlers catch API errors and show them through `notice`.
      // This is only a safety net so the form never stays stuck in "submitting".
      console.error('Student form submission failed:', submitError);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setValues(initialValues);
    setErrors({});
    setTouched({});
    if (onReset) onReset();
    focusField('studentName');
  };

  return (
    <Form noValidate onSubmit={handleSubmit} className="student-form">
      <NoticeAlert notice={notice} className="form-notice" />

      <p className="form-required-note">
        Fields marked with <span className="required-mark">*</span> are required. The form applies
        the same validation rules as the server.
      </p>

      <Row className="g-3 g-md-4">
        {FIELD_CONFIG.map((field) => {
          const options = field.as === 'select' ? buildOptions(field.name, values[field.name]) : [];

          return (
            <Col xs={12} md={field.md} key={field.name}>
              <FormField
                field={field}
                value={values[field.name]}
                error={errors[field.name]}
                options={options}
                onChange={handleChange}
                onBlur={handleBlur}
              />
            </Col>
          );
        })}
      </Row>

      <div className="form-actions">
        {mode === 'edit' && onCancel && (
          <Button
            type="button"
            variant="outline-secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
        )}

        {mode === 'add' && (
          <Button
            type="button"
            variant="outline-secondary"
            onClick={handleReset}
            disabled={(!isDirty && Object.keys(errors).length === 0) || submitting}
            className="btn-icon-text"
          >
            <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
            Reset
          </Button>
        )}

        <Button
          type="submit"
          variant="primary"
          className="btn-icon-text"
          disabled={submitting}
        >
          {submitting ? (
            <>
              <span className="spinner-border spinner-border-sm" aria-hidden="true" />
              {mode === 'edit' ? 'Updating...' : 'Saving...'}
            </>
          ) : (
            <>
              <i className={`bi ${mode === 'edit' ? 'bi-check2-circle' : 'bi-person-plus-fill'}`} aria-hidden="true" />
              {submitLabel}
            </>
          )}
        </Button>
      </div>
    </Form>
  );
}

export default StudentForm;
