/// <reference types="vite/client" />

declare module 'virtual:moonshine-icons' {
  const icons: Record<string, string[]>;
  export default icons;
}

declare module 'virtual:moonshine-layouts' {
  import type { Prebuilt } from './essays/runtime/diagram/bake';
  const layouts: Record<string, Prebuilt>;
  export default layouts;
}
