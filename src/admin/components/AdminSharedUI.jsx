import { RefreshCw, Trash2, Search } from "lucide-react";

function StatusBadge({ active }) {
  return <span className={`admin-status ${active ? "available" : "inactive"}`}>{active ? "Active" : "Inactive"}</span>;
}

function StatCard({ label, value, hint, icon: Icon, tone }) {
  return (
    <div className="admin-stat-card">
      {Icon && (
        <div className={`admin-stat-icon ${tone || ""}`} aria-hidden="true">
          <Icon size={23} />
        </div>
      )}
      <p>{label}</p>
      <h2>{value}</h2>
      {hint && <span>{hint}</span>}
    </div>
  );
}

function ErrorMessage({ children }) {
  if (!children) return null;
  return (
    <div className="admin-error-message" role="alert">
      {children}
    </div>
  );
}

function EmptyRow({ colSpan, children }) {
  return (
    <tr>
      <td colSpan={colSpan} className="admin-empty">
        {children}
      </td>
    </tr>
  );
}

function PageHeading({ title, description, action }) {
  return (
    <div className="admin-page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

function RefreshButton({ onClick, loading, label = "Refresh" }) {
  return (
    <button type="button" className="admin-secondary-button" onClick={onClick} disabled={loading}>
      <RefreshCw size={16} aria-hidden="true" />
      {loading ? "Loading..." : label}
    </button>
  );
}

function ClearButton({ label, onClick, busy }) {
  return (
    <button type="button" className="admin-clear-button" onClick={onClick} disabled={busy}>
      <Trash2 size={16} aria-hidden="true" />
      {busy ? "Deleting..." : label}
    </button>
  );
}

function SearchBox({ label, placeholder, value, onChange }) {
  return (
    <div className="admin-search-box">
      <Search size={19} aria-hidden="true" />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// Start and end date inputs that keep each other in range
function DateRangeFilter({ start, end, onChange }) {
  return (
    <div className="admin-date-filter">
      <label>
        Start Date
        <input type="date" value={start} max={end || undefined} onChange={(e) => onChange({ start: e.target.value, end })} />
      </label>

      <label>
        End Date
        <input type="date" value={end} min={start || undefined} onChange={(e) => onChange({ start, end: e.target.value })} />
      </label>
    </div>
  );
}

// Sortable column header. Uses a real button, so it works with the keyboard.
function SortableTh({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  const arrow = active ? (sort.direction === "asc" ? "↑" : "↓") : "";

  return (
    <th aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="admin-sort-button" onClick={() => onSort(sortKey)}>
        {label} <span aria-hidden="true">{arrow}</span>
      </button>
    </th>
  );
}

function FormGroup({ id, label, required, full, children }) {
  return (
    <div className={`admin-form-group${full ? " admin-form-full" : ""}`}>
      <label htmlFor={id}>
        {label}
        {required && " *"}
      </label>
      {children}
    </div>
  );
}


export { StatusBadge, StatCard, ErrorMessage, EmptyRow, PageHeading, RefreshButton, ClearButton, SearchBox, DateRangeFilter, SortableTh, FormGroup };
