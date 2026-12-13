import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { normalizeBase } from './src/lib/site.ts';

// '/case-atlas' on github.io (set by CI and by the e2e web server), '' for `npm run dev`.
const base = normalizeBase(process.env.BASE_PATH);

export default defineConfig({
	define: {
		// For absolute URLs in <head> (PageMeta.svelte): Kit 3's resolve() is relative while prerendering.
		__BASE_PATH__: JSON.stringify(base)
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Runes mode for the project, not for libraries.
				runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
			},
			// Static site for GitHub Pages. 404.html is the page Pages serves for unknown paths; it
			// boots the client router, which renders +error.svelte.
			adapter: adapter({ fallback: '404.html' }),
			paths: { base },
			prerender: { handleHttpError: 'fail', handleMissingId: 'fail' }
		})
	],
	test: {
		expect: { requireAssertions: true },
		include: ['src/**/*.{test,spec}.ts', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
		environment: 'node',
		testTimeout: 60_000
	}
});
