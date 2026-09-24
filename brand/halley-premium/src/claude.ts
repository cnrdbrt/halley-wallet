// Acceso a Claude desde el artifact (capacidad "sample").
import { useEffect, useState } from 'react';

type Turn = { role: 'user' | 'assistant'; content: string };
type Opts = {
  onText?: (u: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  images?: Blob | Blob[];
  modelTier?: 'default' | 'complex' | 'quick';
  cache?: boolean;
};
export type SampleFn = ((input: string | Turn[], opts?: Opts) => Promise<{ text: string; truncated: boolean }>) & {
  json: <T = unknown>(input: string | Turn[], opts?: Opts) => Promise<T>;
  limits: () => Promise<{ maxPromptBytes: number; images?: { maxCount: number; maxInputBytes: number; mediaTypes: string[] } }>;
};
export type SampleError = { code: string; message: string; text?: string };

/** undefined = todavía no se sabe; null = Claude no está disponible en esta vista. */
export function useSample() {
  const [sample, setSample] = useState<SampleFn | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const c = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
    if (!c?.use) {
      setSample(null);
      return;
    }
    c.use('sample').then(
      (s) => alive && setSample((s as SampleFn) ?? null),
      () => alive && setSample(null),
    );
    return () => {
      alive = false;
    };
  }, []);
  return sample;
}

/** Códigos que ocultan la función para el resto de la visita. */
export const HIDE_CODES = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);

export function errorCopy(e: unknown): string | null {
  const code = (e as SampleError)?.code ?? 'upstream_error';
  switch (code) {
    case 'cancelled':
      return null;
    case 'rate_limited':
      return 'Hiciste muchas consultas seguidas. Esperá un momento y probá de nuevo.';
    case 'session_expired':
      return 'Tu sesión de Claude venció. Volvé a iniciar sesión en claude.ai.';
    case 'refused':
      return 'Claude no respondió este pedido. Probá reformularlo.';
    case 'empty_completion':
      return 'No llegó respuesta. Probá con un pedido más concreto.';
    case 'invalid_json':
      return 'La respuesta llegó con un formato inesperado. Probá de nuevo.';
    case 'prompt_too_large':
      return 'El texto es demasiado largo. Probá con menos.';
    case 'image_rejected':
      return 'No pudimos usar esa imagen. Probá con un PNG o JPG más liviano.';
    case 'images_unavailable':
      return 'Esta vista no permite enviar imágenes a Claude.';
    default:
      return HIDE_CODES.has(code) ? 'Claude no está habilitado para este manual en tu cuenta.' : 'Se cortó la conexión con Claude. Probá de nuevo.';
  }
}
