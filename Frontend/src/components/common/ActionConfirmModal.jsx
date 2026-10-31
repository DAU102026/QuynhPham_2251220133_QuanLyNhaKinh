import React from "react";
import LoadingButton from "./LoadingButton";
import "./ActionConfirmModal.css";

export default function ActionConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
  title = "Xác nhận thao tác",
  message = "Bạn có chắc chắn muốn thực hiện hành động này không?",
  confirmText = "Xác nhận",
  cancelText = "Hủy bỏ",
  variant = "danger", // 'danger' | 'warning' | 'success' | 'primary'
  icon = "⚠️",
}) {
  if (!isOpen) return null;

  return (
    <div
      className="action-modal-overlay"
      onClick={!isLoading ? onClose : undefined}
      role="dialog"
      aria-modal="true"
    >
      <div className="action-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className={`action-modal-icon-wrap variant-${variant}`}>
          <span>{icon}</span>
        </div>
        <h3 className="action-modal-title">{title}</h3>
        <p className="action-modal-desc">{message}</p>

        <div className="action-modal-footer">
          <button
            type="button"
            className="action-modal-btn-cancel"
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelText}
          </button>
          <LoadingButton
            variant={variant}
            loading={isLoading}
            loadingText="Đang xử lý..."
            onClick={onConfirm}
          >
            {confirmText}
          </LoadingButton>
        </div>
      </div>
    </div>
  );
}
