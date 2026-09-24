import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

export function Section({ id, eyebrow, title, lede, children }: { id: string; eyebrow: string; title: string; lede?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="doc-section" aria-labelledby={id + '-t'}>
      <p className="doc-eyebrow">{eyebrow}</p>
      <h2 id={id + '-t'} className="doc-h2">{title}</h2>
      {lede && <p className="doc-lede">{lede}</p>}
      <div className="doc-section-body">{children}</div>
    </section>
  );
}

export function Sub({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="doc-sub">
      <div className="doc-sub-head">
        <h3 className="doc-h3">{title}</h3>
        {note && <p className="doc-note">{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function Specimen({ label, spec, children, pad = true }: { label: string; spec?: ReactNode; children: ReactNode; pad?: boolean }) {
  return (
    <figure className="doc-specimen">
      <div className={'doc-specimen-stage hp-screen' + (pad ? '' : ' no-pad')}>{children}</div>
      <figcaption>
        <b>{label}</b>
        {spec && <span>{spec}</span>}
      </figcaption>
    </figure>
  );
}

export async function copyText(text: string, fallbackEl?: HTMLElement | null) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (fallbackEl) {
      const range = document.createRange();
      range.selectNodeContents(fallbackEl);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    return false;
  }
}

export function Code({ code, label }: { code: string; label: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'sel'>('idle');
  let pre: HTMLPreElement | null = null;
  return (
    <div className="doc-code">
      <div className="doc-code-head">
        <span>{label}</span>
        <button
          type="button"
          className="doc-copy"
          onClick={async () => {
            const ok = await copyText(code, pre);
            setState(ok ? 'ok' : 'sel');
            setTimeout(() => setState('idle'), 2200);
          }}
        >
          {state === 'ok' ? <Check size={15} /> : <Copy size={15} />}
          {state === 'ok' ? 'Copiado' : state === 'sel' ? 'Seleccionado: usá Ctrl+C' : 'Copiar'}
        </button>
      </div>
      <pre ref={(el) => { pre = el; }}><code>{code}</code></pre>
    </div>
  );
}
