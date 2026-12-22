// The drills' situations: seven kinds, two situations each (CONTENT.md §10). A situation draws its
// numbers, returns null when they don't come out clean, and otherwise computes the answer, the
// working and the wrong methods from them. generate.ts retries until a draw passes its checks.
// Situations are invented and name no company.
import type { Tolerance } from '#lib/case-kit/scoring.ts';
import { clean, num, pct, usd } from './format.ts';
import type { DrillDraft, DrillKind } from './types.ts';

/** Seeded draws; the name keeps each draw independent of the others. */
export interface Draw {
	/** A value from lo to hi in steps of `step`. */
	pick(name: string, lo: number, hi: number, step?: number): number;
}

export type Scenario = (d: Draw) => DrillDraft | null;

/** Counts and money (CONTENT.md §4 defaults). */
const REL: Tolerance = { kind: 'rel', full: 0.02, half: 0.05 };
/** Rates and points shown to one decimal place. */
const TENTHS: Tolerance = { kind: 'abs', full: 0.2, half: 0.5 };
/** An average in dollars and cents. */
const CENTS: Tolerance = { kind: 'abs', full: 0.05, half: 0.15 };

// ───────────────────────── Break-even volume after a price change ─────────────────────────

const popcorn: Scenario = (d) => {
	const cost = d.pick('cost', 1, 4);
	const price = d.pick('price', 6, 12);
	const next = price - d.pick('cut', 1, 3);
	const volume = d.pick('volume', 200, 1200, 50);
	const [was, now] = [price - cost, next - cost];
	if (now < 2) return null;
	const answer = (volume * was) / now;
	if (!clean(answer, 0) || answer > 2 * volume) return null;
	return {
		setup: `A cinema sells popcorn at ${usd(price)} a bucket. Each bucket costs ${usd(cost)} to make, and it sells ${num(volume)} a week. It is thinking of cutting the price to ${usd(next)}.`,
		ask: 'How many buckets a week must it sell at the new price to make the same weekly profit as today?',
		unit: 'buckets',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Profit on a bucket today', calc: `${usd(price)} − ${usd(cost)} = ${usd(was)}` },
			{ text: 'Weekly profit to match', calc: `${num(volume)} × ${usd(was)} = ${usd(volume * was)}` },
			{ text: 'Profit on a bucket at the new price', calc: `${usd(next)} − ${usd(cost)} = ${usd(now)}` },
			{ text: 'Buckets needed', calc: `${usd(volume * was)} ÷ ${usd(now)} = ${num(answer)}` }
		],
		rule: 'A price cut comes straight out of the margin, so divide the profit you must match by the new margin, not by the new price.',
		wrong: [
			{
				id: 'revenue',
				value: (volume * price) / next,
				message: 'That many buckets would match today’s sales, not today’s profit. Take the cost of a bucket off both prices first.'
			},
			{
				id: 'extra-only',
				value: answer - volume,
				message: 'That is the extra buckets needed. The question asks for the total a week.'
			}
		],
		given: { price: usd(price), cost: usd(cost), volume: num(volume), next: usd(next) }
	};
};

const sourdough: Scenario = (d) => {
	const cost = d.pick('cost', 1, 5, 0.5);
	const price = d.pick('price', 4, 10, 0.5);
	const rise = d.pick('rise', 0.5, 2, 0.5);
	const next = price + rise;
	const [was, now] = [price - cost, next - cost];
	if (was < 1.5) return null;
	const answer = (rise / now) * 100;
	if (!clean(answer, 1) || answer > 40) return null;
	return {
		setup: `A bakery plans to raise the price of a sourdough loaf from ${usd(price)} to ${usd(next)}. A loaf costs ${usd(cost)} to make, whatever it sells for.`,
		ask: 'What percentage of its loaf sales, by number of loaves, could it lose before profit falls below today’s? Give a positive number, to one decimal place.',
		unit: '%',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			{ text: 'Profit on a loaf today', calc: `${usd(price)} − ${usd(cost)} = ${usd(was)}` },
			{ text: 'Profit on a loaf after the rise', calc: `${usd(next)} − ${usd(cost)} = ${usd(now)}` },
			{ text: 'The rise as a share of the new profit', calc: `(${usd(now)} − ${usd(was)}) ÷ ${usd(now)} = ${pct(answer)}` }
		],
		rule: 'Each loaf you keep earns the new margin, so the loss you can stand is the rise divided by the new margin.',
		wrong: [
			{
				id: 'revenue',
				value: (rise / next) * 100,
				message: 'That is the loss that keeps sales in dollars the same. For profit, compare the margins, not the prices.'
			},
			{
				id: 'old-margin',
				value: (rise / was) * 100,
				message: 'You divided by the old margin. The loaves still sold earn the new margin, so divide by that.'
			}
		],
		given: { price: usd(price), next: usd(next), cost: usd(cost) }
	};
};

// ───────────────────────── Attach rate × margin ─────────────────────────

const warranty: Scenario = (d) => {
	const units = d.pick('units', 200, 900, 50);
	const rate = d.pick('rate', 10, 40, 5);
	const price = d.pick('price', 40, 120, 10);
	const margin = d.pick('margin', 30, 70, 10);
	const sold = (units * rate) / 100;
	const each = (price * margin) / 100;
	const answer = sold * each;
	if (!clean(sold, 0)) return null;
	return {
		setup: `An appliance shop sells ${num(units)} washing machines a month. ${pct(rate)} of buyers add a repair plan at ${usd(price)}, and the shop keeps ${pct(margin)} of that price as profit.`,
		ask: 'How much profit a month do the repair plans bring in?',
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Plans sold a month', calc: `${num(units)} × ${pct(rate)} = ${num(sold)}` },
			{ text: 'Profit on each plan', calc: `${usd(price)} × ${pct(margin)} = ${usd(each)}` },
			{ text: 'Profit a month', calc: `${num(sold)} × ${usd(each)} = ${usd(answer)}` }
		],
		rule: 'An add-on is worth the number of buyers, times the share who take it, times the profit on each one.',
		wrong: [
			{ id: 'revenue', value: sold * price, message: 'That is what buyers pay for the plans. Only part of the price is profit.' },
			{ id: 'everyone', value: units * each, message: 'That gives every buyer a plan. Only some of them add one.' }
		],
		given: { units: num(units), rate: pct(rate), price: usd(price), margin: pct(margin) }
	};
};

const lounge: Scenario = (d) => {
	const bookings = d.pick('bookings', 1000, 6000, 500);
	const before = d.pick('before', 4, 12);
	const after = before + d.pick('rise', 2, 6);
	const price = d.pick('price', 15, 30);
	const cost = d.pick('cost', 5, 12);
	const each = price - cost;
	const extra = (bookings * (after - before)) / 100;
	const answer = extra * each;
	return {
		setup: `A ferry line takes ${num(bookings)} car bookings a month. ${pct(before)} of them add a lounge pass, sold at ${usd(price)}; each pass costs ${usd(cost)} in food and staff. In a trial, a clearer booking screen lifted the share adding a pass to ${pct(after)}.`,
		ask: 'If every booking used the new screen, how much extra profit a month would lounge passes make?',
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Rise in the share adding a pass', calc: `${pct(after)} − ${pct(before)} = ${num(after - before)} points` },
			{ text: 'Extra passes a month', calc: `${num(bookings)} × ${pct(after - before)} = ${num(extra)}` },
			{ text: 'Profit on each pass', calc: `${usd(price)} − ${usd(cost)} = ${usd(each)}` },
			{ text: 'Extra profit a month', calc: `${num(extra)} × ${usd(each)} = ${usd(answer)}` }
		],
		rule: 'A change is worth only the extra sales it causes, each at its profit rather than its price.',
		wrong: [
			{ id: 'revenue', value: extra * price, message: 'That is the extra sales. Take off what each pass costs to provide.' },
			{
				id: 'all-passes',
				value: (bookings * after * each) / 100,
				message: 'That is the profit from every pass. Some were being sold already, so count only the extra ones.'
			}
		],
		given: { bookings: num(bookings), before: pct(before), price: usd(price), cost: usd(cost), after: pct(after) }
	};
};

// ───────────────────────── A fee change with a volume response ─────────────────────────

const craft: Scenario = (d) => {
	const sales = d.pick('sales', 200_000, 900_000, 50_000);
	const fee = d.pick('fee', 8, 15);
	const next = fee + d.pick('rise', 1, 4);
	const fall = d.pick('fall', 5, 25, 5);
	const was = (sales * fee) / 100;
	const left = sales * (1 - fall / 100);
	const now = (left * next) / 100;
	const answer = now - was;
	if (Math.abs(answer) < 0.05 * was || !clean(answer, 0)) return null;
	return {
		setup: `A craft marketplace takes a fee of ${pct(fee)} on ${usd(sales)} of sales a month. It plans to raise the fee to ${pct(next)}, and expects sales to fall by ${pct(fall)} as some sellers leave.`,
		ask: 'By how much would its monthly fee income change? Use a negative number for a fall.',
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Fee income today', calc: `${usd(sales)} × ${pct(fee)} = ${usd(was)}` },
			{ text: 'Sales after the fall', calc: `${usd(sales)} × ${pct(100 - fall)} = ${usd(left)}` },
			{ text: 'Fee income after', calc: `${usd(left)} × ${pct(next)} = ${usd(now)}` },
			{ text: 'Change', calc: `${usd(now)} − ${usd(was)} = ${usd(answer)}` }
		],
		rule: 'The higher fee is charged on a smaller base. Work out income before and after in full, then subtract.',
		wrong: [
			{
				id: 'no-response',
				value: (sales * (next - fee)) / 100,
				message: 'That keeps sales where they are today. The question says some sellers leave.'
			},
			{
				id: 'added',
				value: was * ((next - fee) / fee - fall / 100),
				message: 'You set the two percentage changes against each other by subtracting. They multiply: the new fee applies to the sales that are left.'
			}
		],
		given: { sales: usd(sales), fee: pct(fee), next: pct(next), fall: pct(fall) }
	};
};

const boxOffice: Scenario = (d) => {
	const bookings = d.pick('bookings', 4000, 20_000, 1000);
	const fee = d.pick('fee', 3, 6, 0.5);
	const next = fee - d.pick('cut', 0.5, 1.5, 0.5);
	const cost = d.pick('cost', 0.5, 1.5, 0.5);
	const rise = d.pick('rise', 10, 60, 5);
	const more = bookings * (1 + rise / 100);
	const [each, then] = [fee - cost, next - cost];
	if (then < 0.5) return null;
	const [was, now] = [bookings * each, more * then];
	const answer = now - was;
	if (Math.abs(answer) < 0.05 * was || !clean(answer, 0)) return null;
	return {
		setup: `A theatre website adds a ${usd(fee)} fee to each of its ${num(bookings)} bookings a month, and handling a booking costs it ${usd(cost)}. It expects bookings to rise by ${pct(rise)} if it cuts the fee to ${usd(next)}.`,
		ask: 'By how much would its monthly profit from the fee change? Use a negative number for a fall.',
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Profit from the fee today', calc: `${num(bookings)} × (${usd(fee)} − ${usd(cost)}) = ${usd(was)}` },
			{ text: 'Bookings after the rise', calc: `${num(bookings)} × ${pct(100 + rise)} = ${num(more)}` },
			{ text: 'Profit from the fee after', calc: `${num(more)} × (${usd(next)} − ${usd(cost)}) = ${usd(now)}` },
			{ text: 'Change', calc: `${usd(now)} − ${usd(was)} = ${usd(answer)}` }
		],
		rule: 'More bookings bring more fees and more handling. Compare the whole profit before and after, not just the fee.',
		wrong: [
			{ id: 'no-cost', value: more * next - bookings * fee, message: 'That is the change in fees collected. Every extra booking also costs something to handle.' },
			{ id: 'no-response', value: bookings * (next - fee), message: 'That keeps bookings where they are today. The lower fee is expected to bring more.' }
		],
		given: { fee: usd(fee), bookings: num(bookings), cost: usd(cost), rise: pct(rise), next: usd(next) }
	};
};

// ───────────────────────── Weighted average of rates ─────────────────────────

const shifts: Scenario = (d) => {
	const names = ['Morning', 'Afternoon', 'Evening'];
	const calls = names.map((n) => d.pick(`calls-${n}`, 200, 2400, 100));
	const rates = names.map((n) => d.pick(`rate-${n}`, 40, 90));
	const solved = calls.map((c, i) => (c * rates[i]) / 100);
	const total = calls.reduce((a, b) => a + b, 0);
	const all = solved.reduce((a, b) => a + b, 0);
	const answer = (all / total) * 100;
	if (!clean(answer, 1)) return null;
	return {
		setup: 'A help line works in three shifts. The table shows how many calls each took last week, and the share solved on the first call.',
		table: {
			caption: 'Calls and share solved on the first call, by shift',
			head: ['Shift', 'Calls', 'Solved first time'],
			rows: names.map((n, i) => [n, num(calls[i]), pct(rates[i])])
		},
		ask: 'What percentage of all calls were solved on the first call? Give one decimal place.',
		unit: '%',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			...names.map((n, i) => ({ text: `${n} calls solved`, calc: `${num(calls[i])} × ${pct(rates[i])} = ${num(solved[i])}` })),
			{ text: 'All calls solved, and all calls', calc: `${solved.map(num).join(' + ')} = ${num(all)}; ${calls.map(num).join(' + ')} = ${num(total)}` },
			{ text: 'Share solved', calc: `${num(all)} ÷ ${num(total)} = ${pct(answer)}` }
		],
		rule: 'Rates from groups of different sizes can’t be averaged directly. Go back to the counts, add them up, then divide.',
		wrong: [
			{
				id: 'simple',
				value: rates.reduce((a, b) => a + b, 0) / rates.length,
				message: 'That is the plain average of the three rates. The shifts took different numbers of calls, so the busier ones count for more.'
			}
		],
		given: Object.fromEntries(names.flatMap((n, i) => [[`calls${i}`, num(calls[i])], [`rate${i}`, pct(rates[i])]]))
	};
};

const museum: Scenario = (d) => {
	const members = d.pick('members', 20, 80, 5);
	const theirs = d.pick('theirs', 30, 80);
	const answer = d.pick('others', 8, 50);
	const others = 100 - members;
	const overall = (members * theirs + others * answer) / 100;
	if (members === 50 || theirs - answer < 10 || !clean(overall, 1)) return null;
	const fromMembers = (members * theirs) / 100;
	const naive = 2 * overall - theirs;
	if (naive <= 1) return null;
	return {
		setup: `${pct(members)} of a museum’s visitors are members, and ${pct(theirs)} of members stop at its café. Across all visitors, ${pct(overall)} stop at the café.`,
		ask: 'What percentage of the visitors who aren’t members stop at the café? Give one decimal place if you need it.',
		unit: '%',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			{ text: 'In every hundred visitors, members who stop', calc: `${num(members)} × ${pct(theirs)} = ${num(fromMembers)}` },
			{ text: 'Others who stop', calc: `${num(overall)} − ${num(fromMembers)} = ${num(overall - fromMembers)}` },
			{ text: 'Visitors who aren’t members', calc: `100 − ${num(members)} = ${num(others)}` },
			{ text: 'Share of them who stop', calc: `${num(overall - fromMembers)} ÷ ${num(others)} = ${pct(answer)}` }
		],
		rule: 'An overall rate is each group’s rate weighted by its size. Take off the part you know, then divide by the size of the group that’s left.',
		wrong: [
			{ id: 'equal-groups', value: naive, message: 'That works only if half the visitors are members. Weight each group by its share of visitors.' },
			{
				id: 'not-divided',
				value: overall - fromMembers,
				message: 'Those are non-members who stop, as a share of all visitors. Divide by the share of visitors who aren’t members.'
			}
		],
		given: { members: pct(members), theirs: pct(theirs), overall: pct(overall) }
	};
};

// ───────────────────────── Share against total growth ─────────────────────────

const audiobooks: Scenario = (d) => {
	const fall = d.pick('fall', 5, 25);
	const before = d.pick('before', 8, 40);
	const after = before + d.pick('gain', 2, 15);
	const size = 100 - fall;
	const now = (size * after) / 100;
	const answer = (now / before - 1) * 100;
	const shareGrowth = (after / before - 1) * 100;
	if (answer < 3 || answer > 60 || !clean(answer, 1)) return null;
	return {
		setup: `A bookshop’s total sales fell by ${pct(fall)} last year. Over the same year, audiobooks went from ${pct(before)} of its sales to ${pct(after)}.`,
		ask: 'By what percentage did audiobook sales, in dollars, grow? Give one decimal place.',
		unit: '%',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			{ text: 'Call total sales before the fall 100. Total now', calc: `100 × ${pct(size)} = ${num(size)}` },
			{ text: 'Audiobooks before', calc: `100 × ${pct(before)} = ${num(before)}` },
			{ text: 'Audiobooks now', calc: `${num(size)} × ${pct(after)} = ${num(now)}` },
			{ text: 'Growth', calc: `(${num(now)} − ${num(before)}) ÷ ${num(before)} = ${pct(answer)}` }
		],
		rule: 'A bigger share of a smaller total: part of the gain in share is only the total shrinking. Turn shares back into amounts before you compare them.',
		wrong: [
			{ id: 'share-only', value: shareGrowth, message: 'That is how much the share grew. The total it is a share of got smaller, so sales grew by less.' },
			{
				id: 'subtracted',
				value: shareGrowth - fall,
				message: 'You took the fall in the total off the growth in share. The two multiply: the new share applies to a smaller total.'
			}
		],
		given: { fall: pct(fall), before: pct(before), after: pct(after) }
	};
};

const repairs: Scenario = (d) => {
	const before = d.pick('before', 10, 40);
	const grew = d.pick('grew', 5, 40, 5);
	const fall = d.pick('fall', 5, 25, 5);
	const now = before * (1 + grew / 100);
	const size = 100 - fall;
	const answer = (now / size) * 100;
	if (!clean(answer, 1) || answer > 75) return null;
	return {
		setup: `Repairs brought in ${pct(before)} of a phone shop’s takings last year. This year repair takings grew by ${pct(grew)}, while the shop’s total takings fell by ${pct(fall)}.`,
		ask: 'What percentage of total takings do repairs bring in this year? Give one decimal place.',
		unit: '%',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			{ text: 'Call last year’s takings 100. Repairs this year', calc: `${num(before)} × ${pct(100 + grew)} = ${num(now)}` },
			{ text: 'Total takings this year', calc: `100 × ${pct(size)} = ${num(size)}` },
			{ text: 'Repairs as a share of the total', calc: `${num(now)} ÷ ${num(size)} = ${pct(answer)}` }
		],
		rule: 'A share has a top and a bottom, and both moved. Work out each one, then divide.',
		wrong: [
			{ id: 'old-total', value: now, message: 'That compares this year’s repairs with last year’s total. The total has fallen since.' },
			{
				id: 'multiplied',
				value: (now * size) / 100,
				message: 'You multiplied by the smaller total. A share divides by it, so a falling total pushes the share up.'
			}
		],
		given: { before: pct(before), grew: pct(grew), fall: pct(fall) }
	};
};

// ───────────────────────── Mix shift against rate change ─────────────────────────
// The site's one convention (CONTENT.md §6): mix = Σ Δshare × old rate, rate = Σ new share × Δrate.

const gym: Scenario = (d) => {
	const names = ['Online', 'Walk-in'];
	const s0 = d.pick('s0', 25, 75, 5);
	const s1 = s0 + d.pick('shift', -25, 25, 5);
	const old = [d.pick('old0', 8, 30), d.pick('old1', 30, 65)];
	const next = [old[0] + d.pick('d0', -6, 6), old[1] + d.pick('d1', -6, 6)];
	if (s0 === s1 || s1 < 15 || s1 > 85 || old[0] === next[0] || old[1] === next[1]) return null;
	const [a, b] = [
		[s0, 100 - s0],
		[s1, 100 - s1]
	];
	const rate = (s: number[], r: number[]) => (s[0] * r[0] + s[1] * r[1]) / 100;
	const [was, now, held] = [rate(a, old), rate(b, next), rate(b, old)];
	const answer = held - was;
	if (!clean(answer, 1) || Math.abs(answer) < 1) return null;
	const sum = (s: number[], r: number[]) => s.map((x, i) => `${pct(x)} × ${pct(r[i])}`).join(' + ');
	return {
		setup: 'The table shows where a gym’s new enquiries came from in May and June, and the share of each group who joined.',
		table: {
			caption: 'Share of enquiries and share who joined, by source, May and June',
			head: ['Source', 'Share, May', 'Share, June', 'Joined, May', 'Joined, June'],
			rows: names.map((n, i) => [n, pct(a[i]), pct(b[i]), pct(old[i]), pct(next[i])])
		},
		ask: 'Keep each source’s joining rate at its May level. By how many percentage points did the change in where enquiries came from move the overall joining rate? Use a negative number if it pulled the rate down, and give one decimal place.',
		unit: 'pp',
		answer,
		answerText: num(answer),
		tolerance: TENTHS,
		steps: [
			{ text: 'Overall rate in May', calc: `${sum(a, old)} = ${pct(was)}` },
			{ text: 'June’s mix at May’s rates', calc: `${sum(b, old)} = ${pct(held)}` },
			{ text: 'Effect of the mix', calc: `${pct(held)} − ${pct(was)} = ${num(answer)} pp` }
		],
		rule: 'To see what the mix did on its own, move the shares and hold the rates still. Whatever is left of the change comes from the rates.',
		wrong: [
			{
				id: 'new-rates',
				value: now - rate(a, next),
				message: 'You held the rates at June’s level. The question holds them at May’s.'
			},
			{ id: 'whole', value: now - was, message: 'That is the whole change in the overall rate. Part of it comes from the joining rates themselves.' }
		],
		given: Object.fromEntries(
			[0, 1].flatMap((i) => [
				[`s0${i}`, pct(a[i])],
				[`s1${i}`, pct(b[i])],
				[`r0${i}`, pct(old[i])],
				[`r1${i}`, pct(next[i])]
			])
		)
	};
};

const noodles: Scenario = (d) => {
	const names = ['Lunch', 'Dinner'];
	const s0 = d.pick('s0', 25, 75, 5);
	const s1 = s0 + d.pick('shift', -25, 25, 5);
	const old = [d.pick('old0', 8, 14), d.pick('old1', 18, 30)];
	const next = [old[0] + d.pick('d0', -2, 3), old[1] + d.pick('d1', -3, 4)];
	if (s0 === s1 || s1 < 15 || s1 > 85) return null;
	const [a, b] = [
		[s0, 100 - s0],
		[s1, 100 - s1]
	];
	const avg = (s: number[], r: number[]) => (s[0] * r[0] + s[1] * r[1]) / 100;
	const [was, now, held] = [avg(a, old), avg(b, next), avg(b, old)];
	const answer = now - held;
	if (Math.abs(answer) < 0.4) return null;
	const sum = (s: number[], r: number[]) => s.map((x, i) => `${pct(x)} × ${usd(r[i])}`).join(' + ');
	return {
		setup: 'A noodle bar’s average spend per order moved between spring and summer. The table splits its orders into lunch and dinner.',
		table: {
			caption: 'Share of orders and average spend, lunch and dinner, spring and summer',
			head: ['Orders', 'Share, spring', 'Share, summer', 'Spend, spring', 'Spend, summer'],
			rows: names.map((n, i) => [n, pct(a[i]), pct(b[i]), usd(old[i]), usd(next[i])])
		},
		ask: 'Keep the split between lunch and dinner at its summer level. By how much did the change in what people spend move the average? Answer in dollars and cents, negative if it pulled the average down.',
		unit: 'dollars',
		answer,
		answerText: usd(answer).replace('$', ''),
		tolerance: CENTS,
		steps: [
			{ text: 'Summer’s split at spring’s spend', calc: `${sum(b, old)} = ${usd(held)}` },
			{ text: 'Summer’s split at summer’s spend', calc: `${sum(b, next)} = ${usd(now)}` },
			{ text: 'Effect of the spend', calc: `${usd(now)} − ${usd(held)} = ${usd(answer)}` }
		],
		rule: 'To see what spending did on its own, hold the split still and change only the spend. The rest of the change comes from the split.',
		wrong: [
			{
				id: 'old-shares',
				value: avg(a, next) - was,
				message: 'You used the spring split of orders. The question holds the split at its summer level.'
			},
			{ id: 'whole', value: now - was, message: 'That is the whole change in the average. Part of it comes from the split between lunch and dinner.' }
		],
		given: Object.fromEntries(
			[0, 1].flatMap((i) => [
				[`s0${i}`, pct(a[i])],
				[`s1${i}`, pct(b[i])],
				[`r0${i}`, usd(old[i])],
				[`r1${i}`, usd(next[i])]
			])
		)
	};
};

// ───────────────────────── Expected value ─────────────────────────

const packing: Scenario = (d) => {
	const parcels = d.pick('parcels', 1000, 5000, 1000);
	const wrongRate = d.pick('wrongRate', 2, 8);
	const caught = d.pick('caught', 50, 90, 10);
	const loss = d.pick('loss', 20, 80, 10);
	const cost = d.pick('cost', 0.5, 2, 0.5);
	const bad = (parcels * wrongRate) / 100;
	const found = (bad * caught) / 100;
	const [saved, spent] = [found * loss, parcels * cost];
	const answer = saved - spent;
	if (!clean(found, 0) || Math.abs(answer) < 0.1 * spent) return null;
	return {
		setup: `A warehouse could check every parcel before it leaves, at ${usd(cost)} a parcel. ${pct(wrongRate)} of parcels are packed wrongly, and each one that gets out costs ${usd(loss)} to put right. A check spots ${pct(caught)} of the wrong ones, and those are fixed on the spot at no cost.`,
		ask: `Over ${num(parcels)} parcels, how much would checking save after paying for the checks? Use a negative number if it costs more than it saves.`,
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Parcels packed wrongly', calc: `${num(parcels)} × ${pct(wrongRate)} = ${num(bad)}` },
			{ text: 'Spotted by a check', calc: `${num(bad)} × ${pct(caught)} = ${num(found)}` },
			{ text: 'Cost avoided', calc: `${num(found)} × ${usd(loss)} = ${usd(saved)}` },
			{ text: 'Cost of the checks', calc: `${num(parcels)} × ${usd(cost)} = ${usd(spent)}` },
			{ text: 'Net saving', calc: `${usd(saved)} − ${usd(spent)} = ${usd(answer)}` }
		],
		rule: 'You pay for the check on every parcel but gain only on the few that are wrong and get spotted. Multiply the chances together before you compare.',
		wrong: [
			{ id: 'no-cost', value: saved, message: 'That is the cost avoided. Take off what the checks themselves cost.' },
			{ id: 'catches-all', value: bad * loss - spent, message: 'That assumes a check spots every wrong parcel. It misses some.' }
		],
		given: { cost: usd(cost), wrongRate: pct(wrongRate), loss: usd(loss), caught: pct(caught), parcels: num(parcels) }
	};
};

const courtyard: Scenario = (d) => {
	const dry = d.pick('dry', 30, 80, 5);
	const gain = d.pick('gain', 400, 1500, 100);
	const loss = d.pick('loss', 200, 900, 100);
	const wet = 100 - dry;
	const [up, down] = [(gain * dry) / 100, (loss * wet) / 100];
	const answer = up - down;
	if (dry === 50 || Math.abs(answer) < 50) return null;
	return {
		setup: `A café can book a band for an evening in its courtyard. If it stays dry it makes ${usd(gain)} on the night; if it rains it loses ${usd(loss)}. The chance of a dry evening is ${pct(dry)}.`,
		ask: 'On average, over many evenings like this one, how much would a booking make? Use a negative number for a loss.',
		unit: 'dollars',
		answer,
		answerText: num(answer),
		tolerance: REL,
		steps: [
			{ text: 'Dry evenings add', calc: `${pct(dry)} × ${usd(gain)} = ${usd(up)}` },
			{ text: 'Chance of rain', calc: `100% − ${pct(dry)} = ${pct(wet)}` },
			{ text: 'Wet evenings take away', calc: `${pct(wet)} × ${usd(loss)} = ${usd(down)}` },
			{ text: 'Average for a booking', calc: `${usd(up)} − ${usd(down)} = ${usd(answer)}` }
		],
		rule: 'Weight every outcome by its chance, the bad ones too, and add them up.',
		wrong: [
			{ id: 'dry-only', value: up, message: 'That counts only the dry evenings. The wet ones lose money, so weigh them in too.' },
			{ id: 'even-odds', value: (gain - loss) / 2, message: 'That treats dry and wet as equally likely. Weight each by its chance.' }
		],
		given: { gain: usd(gain), loss: usd(loss), dry: pct(dry) }
	};
};

export const SCENARIOS: Record<DrillKind, Record<string, Scenario>> = {
	'break-even': { popcorn, sourdough },
	attach: { warranty, lounge },
	fee: { craft, 'box-office': boxOffice },
	average: { shifts, museum },
	share: { audiobooks, repairs },
	mix: { gym, noodles },
	expected: { packing, courtyard }
};
