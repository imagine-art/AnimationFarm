// Builds the whole app into one file, demo-dist/index.html, that opens with a double click. Music only.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import base from './vite.config.js';

const TYPES = { txt: 'text/plain', woff2: 'font/woff2', svg: 'image/svg+xml', webp: 'image/webp' };
const data = (file) => {
  const bytes = fs.readFileSync(fileURLToPath(new URL(`./public/${file}`, import.meta.url)));
  return `data:${TYPES[file.split('.').pop()]};base64,${bytes.toString('base64')}`;
};
// Stops the build when the text is gone, so that the demo cannot break in silence when the page changes.
function swap(code, old, fresh) {
  if (!code.includes(old)) throw new Error(`vite.demo.config.js looks for this, and it is not there: ${old}`);
  return code.replaceAll(old, () => fresh);
}
const inlinePublic = {
  name: 'inline-public',
  enforce: 'pre',
  load(id) {
    if (id.endsWith('modules/voice/builtin.js')) return 'export const open = () => {};'; // no voice in the demo
    const deaf = "export const listen = () => Promise.reject(new Error('The demo does not listen'));";
    if (id.endsWith('modules/voice/listen.js')) return deaf; // nor a model that hears someone's own audio
    if (id.endsWith('src/ui/shell.js')) return 'export const startShell = async () => {};'; // and no directory
  },
  transform(code, id) {
    if (id.endsWith('style.css')) return code.replace(/\/fonts\/([\w-]+\.woff2)/g, (_, f) => data(`fonts/${f}`));
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => {
      const notices = `"${data('THIRD-PARTY-NOTICES.txt')}" download="THIRD-PARTY-NOTICES.txt"`; // they travel with the file
      // The directory is not in this file, so the frame around the page goes and only the name stays.
      const name =
        '<header class="alone"><img src="/mark.svg" alt="" width="28" height="28" />AnimationFarm</header>';
      const plain = swap(swap(html, '<!-- part shell -->', name), '<body class="shell"', '<body');
      const alone = swap(plain, '<script src="/theme.js"></script>', ''); // it is light, because the switch is gone too
      const page = swap(swap(alone, '"/mark.svg"', `"${data('mark.svg')}"`), '"./THIRD-PARTY-NOTICES.txt"', notices);
      // The website's list of allowed addresses would block the code and pictures that are inside this file.
      return page.replace(/<meta[^>]*http-equiv="Content-Security-Policy"[^>]*>/i, '');
    },
  },
};

// The editor is the whole demo, so it gets the name that people look for.
const asIndex = {
  name: 'as-index',
  writeBundle: ({ dir }) => fs.renameSync(`${dir}/editor.html`, `${dir}/index.html`),
};

export default mergeConfig(
  { ...base, build: { target: base.build.target, rolldownOptions: { input: 'editor.html' } } }, // one page only
  defineConfig({
    plugins: [inlinePublic, viteSingleFile(), asIndex],
    build: { outDir: 'demo-dist', assetsInlineLimit: 1e9, copyPublicDir: false, cssCodeSplit: false },
  }),
);
