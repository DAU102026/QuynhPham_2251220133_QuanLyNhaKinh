import React from "react";
import "./LoadingButton.css";

export default function LoadingButton({
  children,
  loading = false,
  loadingText,
  disabled = false,
  variant = "primary", // 'primary' | 'danger' | 'warning' | 'success' | 'outline' | 'ghost' | 'secondary'
  size = "md", // 'sm' | 'md' | 'lg'
  icon,
  type = "button",
  onClick,
  className = "",
  title,
  style = {},
  ...rest
}) {
  return (
    <button
      type={type}
      className={`agri-btn agri-btn-${variant} agri-btn-${size} ${loading ? "is-loading" : ""} ${className}`}
      disabled={loading || disabled}
      onClick={onClick}
      title={title}
      style={style}
      {...rest}
    >
      {loading && (
        <span className="agri-btn-spinner" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle
              style={{ opacity: 0.25 }}
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              style={{ opacity: 0.85 }}
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        </span>
      )}
      {!loading && icon && <span className="agri-btn-icon">{icon}</span>}
      <span className="agri-btn-text">
        {loading && loadingText ? loadingText : children}
      </span>
    </button>
  );
}
