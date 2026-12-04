/// <reference types="vite/client" />

declare const __HALLEY_TARGET__: 'web' | 'extension';

interface ImportMetaEnv {
  /** `mock` (default) runs the in-browser backend; `http` talks to apps/api. */
  readonly VITE_API_MODE?: 'mock' | 'http';
  readonly VITE_API_URL?: string;
}

declare module '*.svg' {
  const url: string;
  export default url;
}
