'use client';

export function Table({ children, className = '' }) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border-2 border-ink bg-surface">
      <table className={`w-full text-left border-collapse ${className}`}>{children}</table>
    </div>
  );
}

export function TableHead({ children, className = '' }) {
  return (
    <thead>
      <tr className={`bg-sun-soft border-b-2 border-ink ${className}`}>{children}</tr>
    </thead>
  );
}

export function TableHeaderCell({ children, align = 'left', className = '' }) {
  const alignClass = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  return (
    <th className={`py-2.5 px-4 font-pixel text-[10px] uppercase tracking-[0.06em] text-fg select-none whitespace-nowrap ${alignClass} ${className}`}>
      {children}
    </th>
  );
}

export function TableBody({ children }) {
  return <tbody>{children}</tbody>;
}

export function TableRow({ children, onClick, selected = false, className = '' }) {
  const isClickable = Boolean(onClick);
  return (
    <tr
      onClick={onClick}
      className={`border-b border-line last:border-b-0 transition-colors duration-150 ${
        selected ? 'bg-brand-soft' : 'hover:bg-surface-2'
      } ${isClickable ? 'cursor-pointer' : ''} ${className}`}
    >
      {children}
    </tr>
  );
}

export function TableCell({ children, align = 'left', className = '', ...props }) {
  const alignClass = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  return (
    <td className={`py-3 px-4 text-[14px] text-fg leading-normal ${alignClass} ${className}`} {...props}>
      {children}
    </td>
  );
}
