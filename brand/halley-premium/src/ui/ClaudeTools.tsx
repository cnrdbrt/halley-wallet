import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ImageUp, MessageCircle, Square, X } from 'lucide-react';
import { brandContext, VOICE_RULES, VOCAB } from '../brand/content';
import { errorCopy, HIDE_CODES, useSample, type SampleError, type SampleFn } from '../claude';

function Unavailable({ sample }: { sample: SampleFn | null | undefined }) {
  if (sample === undefined) return <p className="ai-status">Conectando con Claude…</p>;
  return <p className="ai-status">Claude funciona cuando abrís este manual en claude.ai con tu cuenta.</p>;
}

/* ───────── Revisor de voz ───────── */
type VoiceResult = { reescrito: string; cambios: string[]; cumplia: boolean };

export function VoiceReviewer() {
  const sample = useSample();
  const [text, setText] = useState('Error: no se pudo procesar su transacción. Por favor intente nuevamente más tarde.');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<VoiceResult | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const run = async () => {
    if (!sample || !text.trim()) return;
    setBusy(true);
    setMsg(null);
    setRes(null);
    try {
      const out = await sample.json<VoiceResult>(
        `Sos editor de textos de la app Halley. Reescribí el TEXTO siguiendo estas reglas de voz:
${VOICE_RULES.map((r) => `- ${r.title}: ${r.body}`).join('\n')}
Vocabulario (usar → evitar): ${VOCAB.map(([a, b]) => `${a} → ${b}`).join('; ')}.
Formatos: montos es-AR (US$ 3.450,00 · ARS 12.500,00 · 2.500,00 USDT), fechas dd/mm/aaaa, hora 24 h.
Mantené el significado y no inventes datos (montos, plazos, nombres) que el texto no tenga.

Respondé solo con un objeto JSON así: {"reescrito": string, "cambios": [string, …hasta 4, cada uno de una línea], "cumplia": boolean}
"cumplia" es true si el texto original ya respetaba la voz.

TEXTO:
${text.slice(0, 2000)}`,
        { modelTier: 'quick' },
      );
      if (!out || typeof out.reescrito !== 'string') throw { code: 'invalid_json', message: 'shape' };
      setRes({ reescrito: out.reescrito, cambios: Array.isArray(out.cambios) ? out.cambios.map(String).slice(0, 4) : [], cumplia: !!out.cumplia });
    } catch (e) {
      if (HIDE_CODES.has((e as SampleError).code)) setHidden(true);
      setMsg(errorCopy(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-box">
      <div className="ai-box-head">
        <span className="ai-chip"><MessageCircle size={14} /> Claude</span>
        <h4>Revisor de voz</h4>
        <p>Pegá un texto de la app y Claude lo reescribe con la voz de Halley.</p>
      </div>
      {!sample || hidden ? (
        hidden ? <p className="ai-status">{msg}</p> : <Unavailable sample={sample} />
      ) : (
        <>
          <label className="ai-label" htmlFor="voice-in">Texto a revisar</label>
          <textarea id="voice-in" className="ai-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="hp-btn" style={{ minHeight: 48, fontSize: 16, marginTop: 10 }} disabled={busy || !text.trim()} onClick={run}>
            {busy ? 'Revisando…' : 'Revisar con Claude'}
          </button>
          {msg && <p className="ai-error">{msg}</p>}
          {res && (
            <div className="ai-result">
              <span className={'hp-badge ' + (res.cumplia ? 'hp-badge--positive' : 'hp-badge--accent')}>{res.cumplia ? 'Ya respetaba la voz' : 'Reescrito'}</span>
              <p className="ai-rewrite">{res.reescrito}</p>
              {res.cambios.length > 0 && (
                <ul>{res.cambios.map((c, i) => <li key={i}>{c}</li>)}</ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ───────── Auditor de pantallas ───────── */
type Audit = { resumen: string; puntaje: number; aciertos: string[]; problemas: { severidad: string; detalle: string; arreglo: string }[] };

export function ScreenAuditor() {
  const sample = useSample();
  const [imgOk, setImgOk] = useState<boolean | null>(null);
  const [accept, setAccept] = useState('image/png,image/jpeg,image/webp');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState('');
  const [audit, setAudit] = useState<Audit | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sample) return;
    sample.limits().then(
      (l) => {
        setImgOk(!!l.images);
        if (l.images) setAccept(l.images.mediaTypes.join(','));
      },
      () => setImgOk(false),
    );
  }, [sample]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const run = async () => {
    if (!sample || !file) return;
    ctl.current = new AbortController();
    setBusy(true);
    setMsg(null);
    setAudit(null);
    setThinking('Claude está mirando la captura…');
    try {
      const out = await sample.json<Audit>(
        `Sos el responsable de diseño de Halley. Evaluá la CAPTURA adjunta (una pantalla de la app) contra este manual de marca.

${brandContext()}

Mirá color (grafito + un solo acento naranja), tipografía, radios, espaciado, íconos, jerarquía, voz del texto (voseo es-AR) y formato de montos.
Si la imagen no es una pantalla de app, decilo en "resumen" y devolvé listas vacías.
Respondé solo con JSON: {"resumen": string (una oración), "puntaje": number 0-100, "aciertos": [string, …hasta 4], "problemas": [{"severidad": "alta"|"media"|"baja", "detalle": string, "arreglo": string (con el token o componente del manual)}, …hasta 6]}`,
        { images: file, signal: ctl.current.signal, onText: () => setThinking('Escribiendo el informe…') },
      );
      if (!out || typeof out.resumen !== 'string') throw { code: 'invalid_json', message: 'shape' };
      setAudit({
        resumen: out.resumen,
        puntaje: Math.max(0, Math.min(100, Number(out.puntaje) || 0)),
        aciertos: Array.isArray(out.aciertos) ? out.aciertos.map(String).slice(0, 4) : [],
        problemas: Array.isArray(out.problemas)
          ? out.problemas.slice(0, 6).map((p) => ({ severidad: String(p?.severidad ?? 'media'), detalle: String(p?.detalle ?? ''), arreglo: String(p?.arreglo ?? '') }))
          : [],
      });
    } catch (e) {
      const code = (e as SampleError).code;
      if (HIDE_CODES.has(code)) setHidden(true);
      if (code === 'images_unavailable') setImgOk(false);
      setMsg(errorCopy(e));
    } finally {
      setBusy(false);
      setThinking('');
    }
  };

  return (
    <div className="ai-box ai-box--wide">
      <div className="ai-box-head">
        <span className="ai-chip"><MessageCircle size={14} /> Claude</span>
        <h4>Auditor de pantallas</h4>
        <p>Subí una captura de una pantalla de Halley y Claude la compara contra este manual: qué respeta, qué no y con qué token o componente se arregla.</p>
      </div>
      {!sample || hidden ? (
        hidden ? <p className="ai-status">{msg}</p> : <Unavailable sample={sample} />
      ) : imgOk === false ? (
        <p className="ai-status">Esta vista no permite enviarle imágenes a Claude. Usá el chat para preguntar por una pantalla describiéndola.</p>
      ) : (
        <div className="ai-audit">
          <div>
            <label className="ai-drop">
              <input
                type="file"
                accept={accept}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setAudit(null);
                  setMsg(null);
                  setPreview(f ? URL.createObjectURL(f) : null);
                }}
              />
              {preview ? <img src={preview} alt="Captura elegida" /> : (<><ImageUp size={26} strokeWidth={1.75} /><span>Elegí una captura (PNG, JPG o WebP)</span></>)}
            </label>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button type="button" className="hp-btn" style={{ minHeight: 48, fontSize: 16 }} disabled={!file || busy} onClick={run}>
                {busy ? 'Auditando…' : 'Auditar con Claude'}
              </button>
              {busy && (
                <button type="button" className="hp-btn hp-btn--secondary" style={{ width: 'auto', minHeight: 48 }} onClick={() => ctl.current?.abort()}>
                  <Square size={14} /> Detener
                </button>
              )}
            </div>
            {thinking && <p className="ai-status">{thinking}</p>}
            {msg && <p className="ai-error">{msg}</p>}
          </div>
          <div className="ai-report" aria-live="polite">
            {audit ? (
              <>
                <div className="ai-score">
                  <span className="hp-num">{audit.puntaje}</span>
                  <span>/100</span>
                </div>
                <p className="ai-rewrite">{audit.resumen}</p>
                {audit.aciertos.length > 0 && (
                  <>
                    <h5>Respeta</h5>
                    <ul>{audit.aciertos.map((a, i) => <li key={i}>{a}</li>)}</ul>
                  </>
                )}
                {audit.problemas.length > 0 && (
                  <>
                    <h5>A corregir</h5>
                    <ul className="ai-issues">
                      {audit.problemas.map((p, i) => (
                        <li key={i}>
                          <span className={'hp-badge ' + (p.severidad === 'alta' ? 'sev-high' : p.severidad === 'media' ? 'hp-badge--accent' : '')}>{p.severidad}</span>
                          <div><b>{p.detalle}</b><span>{p.arreglo}</span></div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            ) : (
              <p className="ai-placeholder">El informe aparece acá: puntaje, lo que respeta y lo que hay que corregir.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── Chat ───────── */
type Msg = { role: 'user' | 'assistant'; content: string; error?: boolean };
const SUGGESTIONS = [
  '¿Qué color uso para un error?',
  '¿Cómo escribo el botón para confirmar un envío de pesos?',
  '¿Cómo tiene que verse la pantalla de Movimientos?',
  '¿Puedo usar blanco sobre naranja en una insignia?',
];

export function ChatDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sample = useSample();
  const [turns, setTurns] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [live, setLive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [turns, live]);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const send = async (q: string) => {
    const question = q.trim();
    if (!sample || !question || busy) return;
    const history: Msg[] = [...turns.filter((t) => !t.error), { role: 'user', content: question }];
    setTurns((t) => [...t, { role: 'user', content: question }]);
    setDraft('');
    setBusy(true);
    setLive('');
    ctl.current = new AbortController();
    const rules = `Sos el asistente del manual de marca de Halley. Respondé en español rioplatense (voseo), breve y concreto: 2 a 6 oraciones o una lista corta. Basate SOLO en este manual; si algo no está definido, decilo y proponé una opción coherente marcándola como propuesta. Cuando corresponda, nombrá el token (por ejemplo --hp-accent) o el componente (por ejemplo .hp-option). Sin Markdown pesado: usá guiones para listas.\n\n${brandContext()}`;
    const recent = history.slice(-10).map(({ role, content }) => ({ role, content }));
    try {
      const { text } = await sample([{ role: 'user', content: rules }, ...recent], {
        cache: false,
        signal: ctl.current.signal,
        onText: ({ text }) => setLive(text),
      });
      setTurns((t) => [...t, { role: 'assistant', content: text }]);
    } catch (e) {
      const err = e as SampleError;
      if (HIDE_CODES.has(err.code)) setHidden(errorCopy(e));
      if (err.text) setTurns((t) => [...t, { role: 'assistant', content: err.text + ' …' }]);
      const copy = errorCopy(e);
      if (copy && !HIDE_CODES.has(err.code)) setTurns((t) => [...t, { role: 'assistant', content: copy, error: true }]);
    } finally {
      setLive(null);
      setBusy(false);
    }
  };

  return (
    <>
      <div className={'chat-scrim' + (open ? ' is-open' : '')} onClick={onClose} aria-hidden="true" />
      {open && (
      <aside className="chat is-open" role="dialog" aria-modal="false" aria-label="Preguntale a Claude">
        <header className="chat-head">
          <div>
            <span className="ai-chip"><MessageCircle size={14} /> Claude</span>
            <h4>Preguntale al manual</h4>
          </div>
          <button type="button" className="hp-icon-btn" aria-label="Cerrar" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="chat-body">
          {turns.length === 0 && !live && (
            <div className="chat-empty">
              <p>Preguntá por colores, textos, componentes o cómo armar cualquier pantalla de la app. Claude responde con este manual.</p>
              <div className="chat-suggest">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" disabled={!sample || !!hidden || busy} onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={'chat-msg ' + t.role + (t.error ? ' is-error' : '')}>{t.content}</div>
          ))}
          {live !== null && <div className="chat-msg assistant">{live || 'Pensando…'}</div>}
          <div ref={endRef} />
        </div>
        <footer className="chat-foot">
          {!sample || hidden ? (
            hidden ? <p className="ai-status">{hidden}</p> : <Unavailable sample={sample} />
          ) : (
            <form
              className="chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
            >
              <label htmlFor="chat-in" className="sr-only">Tu pregunta</label>
              <textarea
                id="chat-in"
                ref={inputRef}
                rows={1}
                value={draft}
                placeholder="Escribí tu pregunta"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
              />
              {busy ? (
                <button type="button" className="chat-send" aria-label="Detener" onClick={() => ctl.current?.abort()}><Square size={16} /></button>
              ) : (
                <button type="submit" className="chat-send" aria-label="Enviar" disabled={!draft.trim()}><ArrowUp size={18} /></button>
              )}
            </form>
          )}
        </footer>
      </aside>
      )}
    </>
  );
}
