import { Button, Modal } from 'react-bootstrap';

/**
 * Accessible confirmation modal used before deleting a student.
 */
function ConfirmDialog({
  show,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmIcon = 'bi-trash3',
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      show={show}
      onHide={onCancel}
      centered
      backdrop="static"
      aria-labelledby="confirm-dialog-title"
    >
      <Modal.Header closeButton className="border-0">
        <Modal.Title id="confirm-dialog-title" className="h5 fw-bold d-flex align-items-center gap-2">
          <span className="confirm-icon" aria-hidden="true">
            <i className={`bi ${confirmIcon}`} />
          </span>
          {title}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body>{message}</Modal.Body>

      <Modal.Footer className="border-0">
        <Button type="button" variant="outline-secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" variant="danger" onClick={onConfirm} className="btn-icon-text">
          <i className={`bi ${confirmIcon}`} aria-hidden="true" />
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}

export default ConfirmDialog;
