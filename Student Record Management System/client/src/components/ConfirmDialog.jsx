import { Button, Modal } from 'react-bootstrap';

/**
 * Accessible confirmation modal used before deleting a student.
 *
 * While `processing` is true (the delete request is running) both buttons are
 * disabled, the close button is hidden and the dialog cannot be dismissed, so
 * the request cannot be triggered twice or interrupted halfway.
 */
function ConfirmDialog({
  show,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmIcon = 'bi-trash3',
  processing = false,
  processingLabel = 'Please wait...',
  onConfirm,
  onCancel,
}) {
  const handleHide = () => {
    if (!processing) onCancel();
  };

  return (
    <Modal
      show={show}
      onHide={handleHide}
      centered
      backdrop="static"
      keyboard={!processing}
      aria-labelledby="confirm-dialog-title"
    >
      <Modal.Header closeButton={!processing} className="border-0">
        <Modal.Title id="confirm-dialog-title" className="h5 fw-bold d-flex align-items-center gap-2">
          <span className="confirm-icon" aria-hidden="true">
            <i className={`bi ${confirmIcon}`} />
          </span>
          {title}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body>{message}</Modal.Body>

      <Modal.Footer className="border-0">
        <Button type="button" variant="outline-secondary" onClick={onCancel} disabled={processing}>
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={onConfirm}
          className="btn-icon-text"
          disabled={processing}
        >
          {processing ? (
            <>
              <span className="spinner-border spinner-border-sm" aria-hidden="true" />
              {processingLabel}
            </>
          ) : (
            <>
              <i className={`bi ${confirmIcon}`} aria-hidden="true" />
              {confirmLabel}
            </>
          )}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}

export default ConfirmDialog;
