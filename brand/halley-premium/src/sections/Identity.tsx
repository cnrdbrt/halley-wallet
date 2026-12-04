import { Check, X } from 'lucide-react';
import { EXAMPLES, FORMATS, PERSONALITY, PILLARS, VOCAB, VOICE_RULES } from '../brand/content';
import { HalleyLockup, HalleyMark } from '../ui/marks';
import { Section, Sub } from '../ui/doc';
import { VoiceReviewer } from '../ui/ClaudeTools';

const ORBIT = 'M 371.7 123.5 A 188 92 -24 1 1 28.3 276.5 A 188 92 -24 1 1 371.7 123.5';

export function Cover() {
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return (
    <header id="portada" className="cover">
      <div className="cover-copy">
        <p className="doc-eyebrow">Manual de marca · Halley Premium 1.0 · septiembre 2026</p>
        <HalleyLockup size={48} />
        <h1 className="cover-title">Cripto y plata.<br />Un solo saldo.</h1>
        <p className="doc-lede">
          Cómo se ve, cómo habla y cómo se construye Halley. Toma la estructura y el nivel de terminación de Fiwind y le pone la piel de Halley: grafito
          profundo, un solo naranja y la H. Reemplaza al sistema “Halley Everyday” sin tocar ninguna función de la app.
        </p>
        <dl className="cover-facts">
          <div><dt>1</dt><dd>color de acento</dd></div>
          <div><dt>2</dt><dd>tipografías</dd></div>
          <div><dt>32</dt><dd>rutas cubiertas</dd></div>
          <div><dt>3</dt><dd>herramientas con Claude</dd></div>
        </dl>
      </div>
      <div className="cover-art" aria-hidden="true">
        <svg viewBox="0 0 400 400" className="orbit">
          <ellipse cx="200" cy="200" rx="188" ry="92" transform="rotate(-24 200 200)" />
          <ellipse cx="200" cy="200" rx="150" ry="62" transform="rotate(-24 200 200)" />
          {reduce ? (
            <circle className="comet" r="5" cx="371.7" cy="123.5" />
          ) : (
            <circle className="comet" r="5">
              <animateMotion dur="18s" repeatCount="indefinite" path={ORBIT} />
            </circle>
          )}
        </svg>
        <HalleyMark size={168} />
        <span className="cover-art-note">El cometa Halley vuelve cada 76 años. La órbita es el único adorno de la marca.</span>
      </div>
    </header>
  );
}

export function Essence() {
  return (
    <Section
      id="marca"
      eyebrow="Marca"
      title="Qué es Halley"
      lede="Una billetera custodial para Argentina que junta cripto, dólares, euros y pesos en un solo saldo. La plata de la gente se ve y se mueve sin vueltas: sin email, sin frase semilla, sin redes que nadie pidió elegir."
    >
      <Sub title="Pilares" note="Lo que la marca promete. Toda pantalla tiene que poder señalar al menos uno.">
        <div className="doc-grid-4">
          {PILLARS.map((p) => (
            <article key={p.title} className="pillar">
              <h4>{p.title}</h4>
              <p>{p.body}</p>
            </article>
          ))}
        </div>
      </Sub>
      <Sub title="Personalidad" note="Cuatro rasgos y su límite. Si una decisión cruza a la columna del medio, está mal.">
        <div className="doc-table-wrap">
          <table className="doc-table">
            <thead><tr><th>Es</th><th>No es</th><th>Cómo se nota</th></tr></thead>
            <tbody>
              {PERSONALITY.map((p) => (
                <tr key={p.is}><td><b>{p.is}</b></td><td className="hp-2">{p.isnt}</td><td>{p.how}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Sub>
    </Section>
  );
}

export function Voice() {
  return (
    <Section id="voz" eyebrow="Voz y tono" title="Cómo habla" lede="Español rioplatense, con voseo, frases cortas y verbos concretos. Los números mandan: primero el monto, después la explicación.">
      <Sub title="Principios">
        <ol className="rules">
          {VOICE_RULES.map((r) => (
            <li key={r.title}><b>{r.title}</b><span>{r.body}</span></li>
          ))}
        </ol>
      </Sub>
      <div className="doc-grid-2">
        <Sub title="Vocabulario">
          <div className="doc-table-wrap">
            <table className="doc-table">
              <thead><tr><th>Decimos</th><th>Evitamos</th></tr></thead>
              <tbody>{VOCAB.map(([a, b]) => <tr key={a}><td><b>{a}</b></td><td className="hp-2">{b}</td></tr>)}</tbody>
            </table>
          </div>
        </Sub>
        <Sub title="Formatos (es-AR)">
          <div className="doc-table-wrap">
            <table className="doc-table">
              <tbody>{FORMATS.map(([a, b]) => <tr key={a}><td className="hp-2">{a}</td><td className="hp-num"><b>{b}</b></td></tr>)}</tbody>
            </table>
          </div>
        </Sub>
      </div>
      <Sub title="Así sí, así no">
        <div className="examples">
          {EXAMPLES.map((e) => (
            <div key={e.good} className="example">
              <p className="ex-good"><Check size={16} /> {e.good}</p>
              <p className="ex-bad"><X size={16} /> {e.bad}</p>
              <p className="ex-why">{e.why}</p>
            </div>
          ))}
        </div>
      </Sub>
      <VoiceReviewer />
    </Section>
  );
}
