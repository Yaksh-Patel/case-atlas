// The workspace's live notes for one case: reactive text over notes.ts, saved a moment after
// typing stops and flushed when the page is hidden (as the attempt's drafts are).
import { browserStorage } from '#lib/attempt/session.svelte.ts';
import { NOTES_MAX, readNotes, writeNotes } from '#lib/notes.ts';

const SAVE_DELAY = 400;

export class NotesSession {
	text = $state('');
	/** Storage refused the last read or write: the notes last only while this tab is open. */
	unsaved = $state(false);
	readonly #slug: string;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(slug: string) {
		this.#slug = slug;
	}

	load() {
		const kv = browserStorage();
		if (!kv) {
			this.unsaved = true;
			return;
		}
		this.text = readNotes(kv, this.#slug);
	}

	set(text: string) {
		this.text = text.slice(0, NOTES_MAX);
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.flush(), SAVE_DELAY);
	}

	flush() {
		if (this.#timer === undefined) return;
		clearTimeout(this.#timer);
		this.#timer = undefined;
		const kv = browserStorage();
		try {
			if (!kv) throw new Error('no storage');
			writeNotes(kv, this.#slug, this.text, new Date().toISOString());
			this.unsaved = false;
		} catch {
			this.unsaved = true;
		}
	}

	/** After Reset this case (which already removed the stored notes): drop any pending save. */
	clear() {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.text = '';
	}
}
