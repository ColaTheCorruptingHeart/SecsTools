import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import plugin from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { parseReleaseNotes } from './src/config/releaseNotes';
import { flatTools } from './src/config/tools';

const packageText = readFileSync(new URL('./package.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const packageJson = JSON.parse(packageText) as { version: string };

const [latestRelease] = parseReleaseNotes(readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8'));

if (packageJson.version !== latestRelease.version) {
    throw new Error(
        `Release notes version (${latestRelease.version}) must match package version (${packageJson.version}).`,
    );
}

// https://vitejs.dev/config/
export default defineConfig({
    define: {
        __APP_VERSION__: JSON.stringify(packageJson.version),
    },
    plugins: [
        plugin(),
        tailwindcss(),
        {
            name: 'static-route-entries',
            apply: 'build',
            enforce: 'post',
            generateBundle(_, bundle) {
                // Cloudflare serves /tools/foo from /tools/foo.html. Keep the original
                // address (including ?source=...) and let missing assets return 404.
                const entry = bundle['index.html'];
                if (entry?.type !== 'asset') return;
                const routes = ['/home', '/tools', ...flatTools.map(tool => tool.path)];
                for (const route of routes) {
                    this.emitFile({
                        type: 'asset',
                        fileName: route.slice(1) + '.html',
                        source: entry.source,
                    });
                }
            },
        },
        VitePWA({
            injectRegister: false,
            workbox: {
                // Keep hashed static assets cached, but do not precache index.html.
                // A stale entry HTML can point at removed /assets/*.js files after deploy.
                globPatterns: ['**/*.{js,css,ico,png,svg,json,txt,woff2}'],
                cleanupOutdatedCaches: true,
                navigateFallback: undefined,
                skipWaiting: false,
                clientsClaim: false,
            },
            manifest: {
                name: 'SECS Tools',
                short_name: 'SECS Tools',
                description: 'Various SECS tools including Log Timeline Analyzer',
                theme_color: '#ffffff',
                // Add app icons under public/ when needed.
                // icons: [
                //   {
                //     src: '/icon.png',
                //     sizes: '192x192',
                //     type: 'image/png'
                //   }
                // ]
            }
        })
    ],
    server: {
        port: 63897,
    }
})
