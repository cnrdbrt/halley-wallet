import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode } from 'react';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---- Layout ----
export function Screen(props: {
  variant?: 'app' | 'auth';
  children: ReactNode;
  style?: CSSProperties;
  label?: string;
  className?: string;
}) {
  return (
    <main
      className={cx('screen', props.variant === 'auth' && 'screen--auth', props.className)}
      style={props.style}
      aria-label={props.label}
    >
      {props.children}
    </main>
  );
}

export function Header(props: { title?: ReactNode; onBack?: () => void; right?: ReactNode; before?: ReactNode }) {
  return (
    <div className="hdr">
      {props.onBack && (
        <button type="button" className="hdr-back" onClick={props.onBack} aria-label="Back">
          ←
        </button>
      )}
      {props.before}
      {props.title != null && <h1 className="hdr-title" style={{ margin: 0 }}>{props.title}</h1>}
      {props.right != null && <span className="hdr-right">{props.right}</span>}
    </div>
  );
}

/** The slimmer header used on sign-up / log-in screens: back arrow + kicker. */
export function AuthHeader(props: { kicker: ReactNode; onBack?: () => void }) {
  return (
    <div className="hdr hdr--auth">
      {props.onBack && (
        <button type="button" className="hdr-back" onClick={props.onBack} aria-label="Back">
          ←
        </button>
      )}
      <span className="kicker">{props.kicker}</span>
    </div>
  );
}

export const Label = (props: { children: ReactNode; style?: CSSProperties; htmlFor?: string }) => (
  <label className="kicker" style={{ display: 'block', ...props.style }} htmlFor={props.htmlFor}>
    {props.children}
  </label>
);

export const ErrorText = (props: { children?: ReactNode; small?: boolean; style?: CSSProperties }) => (
  <div className={cx('err', props.small && 'err--sm')} role={props.children ? 'alert' : undefined} style={props.style}>
    {props.children}
  </div>
);

// ---- Buttons ----
type BtnVariant = 'primary' | 'ghost' | 'panel' | 'danger' | 'telegram';
export function Button({
  variant = 'primary', size, className, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx('btn', variant !== 'primary' && `btn--${variant}`, size === 'md' && 'btn--md', className)}
    />
  );
}

// ---- Inputs ----
export function TextInput({
  bad, variant, className, ...rest
}: InputHTMLAttributes<HTMLInputElement> & { bad?: boolean; variant?: 'auth' | 'code' }) {
  return (
    <input
      {...rest}
      aria-invalid={bad || undefined}
      className={cx(
        'input',
        variant === 'auth' && 'input--auth',
        variant === 'code' && 'input--code',
        rest.type === 'password' && 'input--secret',
        bad && 'is-bad',
        className,
      )}
    />
  );
}

export function AmountInput(props: {
  value: string;
  onChange: (v: string) => void;
  bad?: boolean;
  prefix?: ReactNode;
  unit?: ReactNode;
  onMax?: () => void;
  height?: number;
  label: string;
}) {
  return (
    <div className={cx('amount', props.bad && 'is-bad')} style={props.height ? { height: props.height } : undefined}>
      {props.prefix != null && (
        <span style={{ font: '700 22px var(--font)', color: 'var(--mute)', marginRight: 6 }}>{props.prefix}</span>
      )}
      <input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder="0.00"
        inputMode="decimal"
        aria-label={props.label}
        aria-invalid={props.bad || undefined}
      />
      {props.unit != null && <span className="amount-unit">{props.unit}</span>}
      {props.onMax && (
        <button type="button" className="mini-btn" onClick={props.onMax}>
          Max
        </button>
      )}
    </div>
  );
}

// ---- Segmented ----
export interface SegOption<T extends string> {
  id: T;
  label: ReactNode;
  icon?: string;
}
export function Segmented<T extends string>(props: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: '13' | 'sm';
  style?: CSSProperties;
}) {
  return (
    <div
      className={cx('seg', props.size === '13' && 'seg--13', props.size === 'sm' && 'seg--sm')}
      style={{ gridTemplateColumns: `repeat(${props.options.length},1fr)`, ...props.style }}
      role="group"
      aria-label={props.label}
    >
      {props.options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === props.value} onClick={() => props.onChange(o.id)}>
          {o.icon && <img src={o.icon} alt="" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PillSegmented<T extends string>(props: {
  options: { id: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  pad?: number;
}) {
  return (
    <div className="pill-seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === props.value}
          onClick={() => props.onChange(o.id)}
          style={props.pad ? { padding: `0 ${props.pad}px` } : undefined}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Cards ----
export const Card = (props: { children: ReactNode; style?: CSSProperties }) => (
  <div className="card" style={props.style}>
    {props.children}
  </div>
);

export function Row(props: { label: ReactNode; children: ReactNode; stack?: boolean; valueStyle?: CSSProperties }) {
  return (
    <div className={cx('row', props.stack && 'row--stack')}>
      <span className="row-label">{props.label}</span>
      <span className={props.stack ? 'row-value--addr' : 'row-value'} style={props.valueStyle}>
        {props.children}
      </span>
    </div>
  );
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      className="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
    />
  );
}

export function Choice(props: {
  name: ReactNode;
  sub?: ReactNode;
  checked: boolean;
  onSelect?: () => void;
  disabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.checked}
      disabled={props.disabled}
      className={cx('choice', props.disabled && 'is-off')}
      onClick={props.onSelect}
    >
      <span className="choice-body">
        <span className="choice-name">{props.name}</span>
        {props.sub != null && <span className="choice-sub">{props.sub}</span>}
      </span>
      {props.trailing ?? <span className="choice-dot" />}
    </button>
  );
}

export function MethodButton(props: {
  icon: ReactNode;
  telegram?: boolean;
  name: ReactNode;
  sub: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="method" onClick={props.onClick}>
      <span className={cx('method-icon', props.telegram && 'method-icon--telegram')}>{props.icon}</span>
      <span style={{ flex: 1 }}>
        <div style={{ fontWeight: 700 }}>{props.name}</div>
        <div style={{ fontSize: 12, color: 'var(--mute)', marginTop: 2, lineHeight: 1.4 }}>{props.sub}</div>
      </span>
      <span className="mute">›</span>
    </button>
  );
}

// ---- Overlays ----
export function Sheet(props: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  maxHeight?: string;
}) {
  return (
    <>
      <button type="button" className="scrim" onClick={props.onClose} aria-label="Close" tabIndex={-1} />
      <div className="sheet" role="dialog" aria-modal="true" style={props.maxHeight ? { maxHeight: props.maxHeight } : undefined}>
        <div className="sheet-hdr">
          <span className="sheet-title">{props.title}</span>
          <button type="button" className="sheet-close" onClick={props.onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
        {props.footer}
      </div>
    </>
  );
}

export const Toast = (props: { text: string }) =>
  props.text ? (
    <div className="toast" role="status">
      {props.text}
    </div>
  ) : null;

export const Loading = (props: { label?: string }) => (
  <div className="spinner-wrap" role="status">
    {props.label ?? 'Loading…'}
  </div>
);
