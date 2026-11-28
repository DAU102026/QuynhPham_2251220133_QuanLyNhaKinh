import "./Pagination.css";

/**
 * Slice an array for the requested 1-based page and pageSize.
 */
export function paginateItems(items, currentPage, pageSize = 10) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

function getPageNumbers(safePage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  if (safePage > 3) pages.push("ellipsis-start");
  const start = Math.max(2, safePage - 1);
  const end = Math.min(totalPages - 1, safePage + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (safePage < totalPages - 2) pages.push("ellipsis-end");
  pages.push(totalPages);
  return pages;
}

/**
 * Shared emerald-themed Pagination bar.
 */
export default function Pagination({
  currentPage = 1,
  totalItems = 0,
  pageSize = 10,
  onPageChange,
  itemLabel = "bản ghi",
}) {
  if (!totalItems || totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, totalItems);
  const pages = getPageNumbers(safePage, totalPages);

  return (
    <div className="app-pagination-container">
      <div className="app-pagination-info">
        Hiển thị <strong>{startItem}–{endItem}</strong> / tổng <strong>{totalItems}</strong> {itemLabel} • Trang{" "}
        <strong>{safePage}</strong> / <strong>{totalPages}</strong>
      </div>

      <div className="app-pagination-controls">
        <button
          type="button"
          className="app-page-btn app-page-nav"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          title="Về trang trước"
        >
          ← Trang trước
        </button>

        <div className="app-page-numbers">
          {pages.map((p) =>
            typeof p === "string" ? (
              <span key={p} className="app-page-ellipsis">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                className={`app-page-btn ${p === safePage ? "active" : ""}`}
                onClick={() => onPageChange(p)}
                title={`Trang ${p}`}
              >
                {p}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          className="app-page-btn app-page-nav"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          title="Sang trang sau"
        >
          Trang sau →
        </button>
      </div>
    </div>
  );
}
