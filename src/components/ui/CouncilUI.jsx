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
    <div
      className={`swsc-stat-grid swsc-stat-cols-${columns} ${className}`.trim()}
    >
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
