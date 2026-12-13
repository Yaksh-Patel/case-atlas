// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** The open BottomSheet's id (shallow routing: Back closes it). */
			sheet?: string;
			/** The workspace step a history entry shows (shallow routing, chunk 5). */
			step?: import('#lib/progress/types.ts').Step;
		}
		// interface Platform {}
	}
}

export {};
