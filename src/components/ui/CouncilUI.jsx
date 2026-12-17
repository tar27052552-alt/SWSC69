import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export function PageHeader({ icon: Icon, eyebrow, title, subtitle, actions }) {
  return (
    <div className="swsc-page-header">
      <div className="swsc-page-header-main">
        {eyebrow && <div className="swsc-page-eyebrow">{eyebrow}</div>}
        <h1 className="swsc-page-title">
          {Icon && (
            <span className="swsc-page-title-icon">
              <Icon size={20} />
            </span>
          )}
          <span>{title}</span>
        </h1>
        {subtitle && <p className="swsc-page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="swsc-page-actions">{actions}</div>}
    </div>
  );
}

export function StatGrid({ columns = 4, children, className = '' }) {
  return (
    <div className={`swsc-stat-grid swsc-stat-cols-${columns} ${className}`.trim()}>
      {children}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, sub, tone = 'purple', onClick }) {
  return (
    <div
      className={`swsc-stat-card swsc-tone-${tone}${onClick ? ' swsc-clickable' : ''}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div className="swsc-stat-body">
        <div className="swsc-stat-label">{label}</div>
        <div className="swsc-stat-value">{value}</div>
        {sub && <div className="swsc-stat-sub">{sub}</div>}
      </div>
      {Icon && (
        <div className={`swsc-stat-icon swsc-icon-${tone}`}>
          <Icon size={20} />
        </div>
      )}
    </div>
  );
}

export function SectionCard({ title, subtitle, actions, children, noPadding = false, className = '' }) {
  return (
    <section className={`swsc-section-card ${className}`.trim()}>
      {(title || actions) && (
        <div className="swsc-section-head">
          <div>
            {title && <h2 className="swsc-section-title">{title}</h2>}
            {subtitle && <p className="swsc-section-sub">{subtitle}</p>}
          </div>
          {actions && <div className="swsc-section-actions">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'swsc-section-body'}>{children}</div>
    </section>
  );
}

export function TabBar({ tabs, active, onChange, className = '' }) {
  return (
    <div className={`swsc-tab-bar ${className}`.trim()} role="tablist">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`swsc-tab-btn${isActive ? ' active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {Icon && <Icon size={15} />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== 0 && (
              <span className="swsc-tab-badge">{tab.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function StatusBadge({ tone = 'purple', children, className = '' }) {
  return <span className={`swsc-badge swsc-badge-${tone} ${className}`.trim()}>{children}</span>;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="swsc-empty-state">
      {Icon && (
        <div className="swsc-empty-icon">
          <Icon size={28} />
        </div>
      )}
      {title && <h3>{title}</h3>}
      {description && <p>{description}</p>}
      {action && <div className="swsc-empty-action">{action}</div>}
    </div>
  );
}

export function LoadingSpinner({ label = 'กำลังโหลดข้อมูล...' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '44px 16px', color: '#6b21a8' }}>
      <Loader2 size={28} style={{ animation: 'spin 0.9s linear infinite' }} />
      <span style={{ fontSize: 13.5, fontWeight: 600, color: '#52525b' }}>{label}</span>
    </div>
  );
}

export function InlineAlert({ tone = 'info', title, children, onClose }) {
  const palette = {
    success: { bg: '#ecfdf5', border: '#a7f3d0', color: '#065f46', Icon: CheckCircle2 },
    error: { bg: '#fef2f2', border: '#fecaca', color: '#991b1b', Icon: AlertCircle },
    warning: { bg: '#fffbeb', border: '#fde68a', color: '#92400e', Icon: AlertCircle },
    info: { bg: '#faf5ff', border: '#e9d5ff', color: '#4a1270', Icon: Info },
  }[tone] || { bg: '#faf5ff', border: '#e9d5ff', color: '#4a1270', Icon: Info };
  const Icon = palette.Icon;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '12px 14px',
        borderRadius: 12,
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        color: palette.color,
        fontSize: 13.5,
        lineHeight: 1.5,
        marginBottom: 14,
      }}
    >
      <Icon size={18} style={{ flexShrink: 0, marginTop: 1 }} />
      <div style={{ flex: 1 }}>
        {title && <div style={{ fontWeight: 700, marginBottom: 2 }}>{title}</div>}
        <div>{children}</div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดข้อความ"
          style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2, opacity: 0.7 }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, width = 560, children, footer }) {
  if (!open) return null;
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        background: 'rgba(20, 8, 36, 0.56)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: width,
          maxHeight: '90vh',
          background: '#fff',
          borderRadius: 18,
          border: '1px solid #e9dff2',
          boxShadow: '0 24px 60px rgba(30, 10, 46, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: '16px 20px',
            background: 'linear-gradient(135deg, #2d1046, #4a1270)',
            color: '#fff',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>{title}</h3>
            {subtitle && <p style={{ margin: '3px 0 0', fontSize: 12.5, opacity: 0.85 }}>{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            style={{ background: 'rgba(255,255,255,0.14)', border: 'none', borderRadius: 8, width: 32, height: 32, color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <X size={18} />
          </button>
        </div>
        <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>{children}</div>
        {footer && (
          <div style={{ padding: '12px 20px', borderTop: '1px solid #f1ebf7', background: '#faf8fc', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmText = 'ยืนยัน', cancelText = 'ยกเลิก', tone = 'danger', busy = false, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      width={420}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
            {cancelText}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'กำลังดำเนินการ...' : confirmText}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, fontSize: 14, color: '#3f3f46', lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}

export function Field({ label, required = false, hint, children, className = '' }) {
  return (
    <label className={className} style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700, color: '#2d1046' }}>
      <span>
        {label}
        {required && <span style={{ color: '#dc2626', marginLeft: 3 }}>*</span>}
      </span>
      {children}
      {hint && <span style={{ fontSize: 12, fontWeight: 500, color: '#64748b' }}>{hint}</span>}
    </label>
  );
}
