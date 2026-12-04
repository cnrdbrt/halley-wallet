import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { COMPONENTS_CSS } from './brand/components.css';
import { TOKENS_CSS, TYPE_CSS } from './brand/tokens';
import { ChatDrawer } from './ui/ClaudeTools';
import { HalleyLockup } from './ui/marks';
import { Cover, Essence, Voice } from './sections/Identity';
import { Color, Icons, Logo, Shape, Typography } from './sections/Visual';
import { ClaudeSection, Components, Inventory, Reference, Screens, Tokens } from './sections/Build';

const NAV = [
  ['marca', 'Marca'],
  ['voz', 'Voz y tono'],
  ['logo', 'Logo'],
  ['color', 'Color'],
  ['tipografia', 'Tipografía'],
  ['iconos', 'Iconografía'],
  ['forma', 'Forma y espacio'],
  ['componentes', 'Componentes'],
  ['pantallas', 'Pantallas'],
  ['inventario', 'Inventario'],
  ['referencia', 'De Fiwind a Halley'],
  ['tokens', 'Tokens'],
  ['claude', 'Claude'],
] as const;

export default function App() {
  const [chat, setChat] = useState(false);
  const [current, setCurrent] = useState<string>('portada');

  useEffect(() => {
    const els = NAV.map(([id]) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setCurrent(vis[0].target.id);
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <style>{TOKENS_CSS + '\n' + TYPE_CSS + '\n' + COMPONENTS_CSS}</style>
      <div className="doc">
        <aside className="doc-side">
          <a href="#portada" className="doc-brand"><HalleyLockup size={28} /></a>
          <nav aria-label="Secciones del manual">
            {NAV.map(([id, label]) => (
              <a key={id} href={'#' + id} aria-current={current === id ? 'true' : undefined}>{label}</a>
            ))}
          </nav>
          <button type="button" className="doc-ask" onClick={() => setChat(true)}>
            <MessageCircle size={16} /> Preguntale a Claude
          </button>
          <p className="doc-side-foot">Halley Premium 1.0 · es-AR</p>
        </aside>
        <main className="doc-main">
          <Cover />
          <Essence />
          <Voice />
          <Logo />
          <Color />
          <Typography />
          <Icons />
          <Shape />
          <Components />
          <Screens />
          <Inventory />
          <Reference />
          <Tokens />
          <ClaudeSection onOpenChat={() => setChat(true)} />
          <footer className="doc-footer">
            <HalleyLockup size={22} />
            <span>Manual de marca · Halley Premium 1.0 · septiembre 2026</span>
          </footer>
        </main>
      </div>
      {!chat && (
        <button type="button" className="fab" onClick={() => setChat(true)} aria-label="Preguntale a Claude">
          <MessageCircle size={20} /> <span>Claude</span>
        </button>
      )}
      <ChatDrawer open={chat} onClose={() => setChat(false)} />
    </>
  );
}
