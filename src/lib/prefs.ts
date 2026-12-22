// Display preferences. Not progress: that gets its own keys (PRODUCT.md → What is saved). Every
// key is prefixed, because yaksh-patel.github.io is shared with the personal site and the other
// Atlases. The inline script in src/app.html reads PREFS_KEY too (checked by prefs.test.ts).

export const STORAGE_PREFIX = 'case-atlas:v1:';
export const PREFS_KEY = `${STORAGE_PREFIX}prefs`;

export type Theme = 'light' | 'dark';

export interface Prefs {
	/** Absent until the user picks one; until then the site follows the OS. */
	theme?: Theme;
	/** The case list's last query string (no `?`), restored when /cases/ opens bare. */
	listQuery?: string;
	/** The "How a case works" strip was dismissed. */
	introSeen?: boolean;
	/** The workspace's Notes card is folded to its heading (≥ 1024). */
	notesFolded?: boolean;
	/** The workspace's Case file is folded to a rail, for a wider Evidence pane (≥ 1280). */
	fileFolded?: boolean;
}

export function readPrefs(): Prefs {
	try {
		const raw = localStorage.getItem(PREFS_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Prefs) : {};
	} catch {
		return {};
	}
}

export function writePrefs(patch: Partial<Prefs>): void {
	try {
		localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
	} catch {
		// Private mode or storage full: the choice lasts for this page only.
	}
}
