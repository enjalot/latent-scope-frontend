import { createServer } from 'vite';

// Build-time ELK diagram layout baking across all Moonshine essays.
// In `vite dev`, `virtual:moonshine-layouts` is empty and ELK runs on demand.
// In `vite build`, every essay's DiagramFigure specs are laid out once in Node
// and baked into `virtual:moonshine-layouts`, letting us drop the ~1.4 MB
// elkjs bundle when every figure could be checked at build time.

const VIRTUAL = 'virtual:moonshine-layouts';
const RESOLVED = '\0' + VIRTUAL;
const ELK = 'elkjs/lib/elk.bundled.js';
const ELK_STUB = '\0moonshine-no-elk';

export default function moonshineLayoutsPlugin() {
  let config;
  let layouts = {};
  let dropElk = false;

  async function bake() {
    const server = await createServer({
      root: config.root,
      configFile: config.configFile ?? false,
      mode: config.mode,
      logLevel: 'error',
      appType: 'custom',
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
      const mod = await server.ssrLoadModule('/src/essays/runtime/diagram/bake.ts');
      return await mod.bakeLayouts();
    } finally {
      await server.close();
    }
  }

  return {
    name: 'moonshine-layouts',
    enforce: 'pre',
    configResolved(c) {
      config = c;
    },
    async buildStart() {
      if (config.command !== 'build' || config.build.ssr) return;
      const say = (msg) => config.logger.info(`moonshine: ${msg}`);
      try {
        const out = await bake();
        layouts = out.layouts;
        const n = Object.keys(layouts).length;
        const keep = Boolean(process.env.MOONSHINE_KEEP_ELK) || out.unchecked.length > 0;
        dropElk = !keep;
        say(`${n} diagram${n === 1 ? '' : 's'} laid out at build time.`);
        if (out.unchecked.length) {
          say(
            `the layout engine stays in the bundle (lazy chunk), because ${out.unchecked.length} figure${out.unchecked.length === 1 ? '' : 's'} could not be rendered outside a browser: ${out.unchecked.join(', ')}.`
          );
        } else if (dropElk) {
          say('the layout engine is left out of the bundle.');
        }
      } catch (err) {
        layouts = {};
        dropElk = false;
        config.logger.warn(
          `moonshine: could not lay diagrams out at build time (${err instanceof Error ? err.message : String(err)}). The layout engine stays in the bundle as a lazy chunk.`
        );
      }
    },
    resolveId(id) {
      if (id === VIRTUAL) return RESOLVED;
      if (id === ELK && dropElk) return ELK_STUB;
      return null;
    },
    load(id) {
      if (id === RESOLVED) return `export default ${JSON.stringify(layouts)}`;
      if (id === ELK_STUB) {
        return `export default class { layout() { return Promise.reject(new Error('the layout engine is not part of this build')) } }`;
      }
      return null;
    },
  };
}
