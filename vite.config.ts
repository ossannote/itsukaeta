import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, type Dirent } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string; dependencies: Record<string, string> };
const preview = process.env.ITSUKAETA_PREVIEW === '1';
const base = preview ? '/itsukaeta/preview/' : '/itsukaeta/';
const appName = preview ? 'いつかえた（確認用）' : 'いつかえた';
// 本番と確認用が互いのキャッシュを消さないよう、頭の部分を分ける
const cachePrefix = preview ? 'itsukaeta-preview-' : 'itsukaeta-app-';

/** アプリに含まれるライブラリの名前、版、ライセンスを package.json から作る */
function licenses(): Plugin {
  const id = 'virtual:licenses';
  return {
    name: 'itsukaeta-licenses',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(source) {
      if (source !== `\0${id}`) return;
      const list = Object.keys(pkg.dependencies).map((name) => {
        const info = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
        const file = readdirSync(`node_modules/${name}`).find((f) => /^licen[cs]e/i.test(f));
        if (!file) throw new Error(`${name} のライセンス本文が見つかりません`);
        return { name, version: info.version, license: info.license, text: readFileSync(`node_modules/${name}/${file}`, 'utf8') };
      });
      const own = readFileSync('LICENSE', 'utf8');
      return `export const own = ${JSON.stringify(own)};\nexport const libraries = ${JSON.stringify(list)};`;
    },
  };
}

/** manifest と Service Worker を書き出す。Service Worker には保存するファイルの一覧を埋め込む */
function pwa(): Plugin {
  return {
    name: 'itsukaeta-pwa',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => ({
        html: html.replaceAll('%APP_NAME%', appName),
        tags: [
          {
            tag: 'meta',
            injectTo: 'head-prepend',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content:
                "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'",
            },
          },
        ],
      }),
    },
    generateBundle() {
      const manifest = {
        id: base,
        name: appName,
        short_name: appName,
        description: '家電の保証と交換日の記録',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f1f5fd',
        theme_color: '#f1f5fd',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest) });
    },
    writeBundle(options) {
      const dir = options.dir!;
      const files = (readdirSync(dir, { recursive: true, withFileTypes: true }) as Dirent[])
        .filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => `${f.parentPath}/${f.name}`.slice(dir.length + 1))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(`${dir}/${f}`));
      const template = readFileSync('src/sw.js', 'utf8');
      hash.update(template);
      const sw = template
        .replace("'__PREFIX__'", JSON.stringify(cachePrefix))
        .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace("['__FILES__']", JSON.stringify(files));
      writeFileSync(`${dir}/sw.js`, sw);
    },
  };
}

export default defineConfig({
  base,
  define: { __PREVIEW__: JSON.stringify(preview), __VERSION__: JSON.stringify(pkg.version) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: [licenses(), pwa()],
  build: { target: ['safari16', 'es2022'], assetsInlineLimit: 0 },
  test: {
    include: ['tests/**/*.test.ts'],
    // 端末の時間帯が日本でなくても日付がずれないことを確かめる
    env: { TZ: 'America/Los_Angeles' },
  },
});
