import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against the production build, served under the same base path as github.io.
// The seven projects of DESIGN.md §9. Chrome projects use the installed Google Chrome (no browser
// download); the WebKit projects (iPhone) need `npx playwright install webkit` once.
const BASE = '/case-atlas';
// E2E_PORT lets parallel worktrees run their own servers without sharing one.
const PORT = Number(process.env.E2E_PORT ?? 4174);
const chrome = { channel: 'chrome' as const };

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? 'github' : 'list',
	use: {
		baseURL: `http://localhost:${PORT}${BASE}/`,
		trace: 'retain-on-failure'
	},
	projects: [
		{ name: 'desktop-1440', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1440, height: 900 } } },
		{ name: 'desktop-1280', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1280, height: 800 } } },
		{ name: 'desktop-1024', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1024, height: 768 } } },
		{
			name: 'tablet-768',
			use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true }
		},
		{ name: 'phone-390', use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } } },
		{
			name: 'phone-360',
			use: { ...devices['Galaxy S9+'], ...chrome, viewport: { width: 360, height: 740 }, deviceScaleFactor: 3 }
		},
		{ name: 'phone-landscape', use: { ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 390 } } }
	],
	// CI builds once and hands the build to the test job, so E2E_PREBUILT=1 skips the build here.
	webServer: {
		command: `${process.env.E2E_PREBUILT ? '' : 'npm run build && '}npx vite preview --port ${PORT} --strictPort`,
		env: { BASE_PATH: BASE },
		url: `http://localhost:${PORT}${BASE}/`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
