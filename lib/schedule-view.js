/**
 * Read-only projection of DSH's built-in Schedule tasks (the「自动化任务」page).
 *
 * The two automations answer different questions — this plugin runs something at
 * a lifecycle moment, the built-in Schedule delivers a prompt at a clock time —
 * so the panel shows both side by side instead of making the user remember which
 * page owns which. The built-in `schedule` service stays the only writer: this
 * module reads its `catalog()` and never touches storage.
 *
 * @module dsh-automations/schedule-view
 */

/** Longest prompt preview kept for the panel (one collapsed line). */
const PREVIEW_CHARS = 160;

/**
 * Ceiling on one catalog read. The panel polls every few seconds; a service that
 * never settles (storage still initialising, a wedged domain) must not hang the
 * whole `/state` response, so the summary degrades to an error row instead.
 */
const CATALOG_TIMEOUT_MS = 2000;

const WEEKDAYS_ZH = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * `HH:mm:ss.SSS` (the stored wall-clock form) as `HH:mm`.
 *
 * @param time - stored time.
 * @returns the compact clock, or the input when it does not look like a time.
 */
function clockOf(time) {
	const text = String(time ?? "");
	const match = /^(\d{1,2}):(\d{2})/.exec(text);
	if (match === null) return text;
	return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/**
 * @param seconds - an interval.
 * @param zh - Chinese when true.
 * @returns e.g. `90 分钟` / `90m`, `2 小时` / `2h`.
 */
function intervalText(seconds, zh) {
	const value = Math.max(1, Math.round(Number(seconds) || 0));
	if (value % 3600 === 0) return zh ? `${value / 3600} 小时` : `${value / 3600}h`;
	if (value % 60 === 0) return zh ? `${value / 60} 分钟` : `${value / 60}m`;
	return zh ? `${value} 秒` : `${value}s`;
}

/**
 * @param days - ISO weekdays (1=Monday … 7=Sunday).
 * @param zh - Chinese when true.
 * @returns e.g. `一、三` / `Mon, Wed`.
 */
function weekdaysText(days, zh) {
	const list = Array.isArray(days) ? days : [];
	const names = zh ? WEEKDAYS_ZH : WEEKDAYS_EN;
	return list.map((day) => names[Number(day) - 1] ?? String(day)).join(zh ? "、" : ", ");
}

/**
 * One stored rule as a short human phrase.
 *
 * @param record - a ScheduleRecord.
 * @param zh - Chinese when true.
 * @returns the phrase.
 */
function frequencyOf(record, zh) {
	switch (record.kind) {
		case "after":
			return zh ? `一次性 · 延迟 ${intervalText(record.afterSeconds, true)}` : `One-shot · after ${intervalText(record.afterSeconds, false)}`;
		case "at":
			return zh ? "一次性" : "One-shot";
		case "every":
			return zh ? `每 ${intervalText(record.everySeconds, true)}` : `Every ${intervalText(record.everySeconds, false)}`;
		case "daily":
			return zh ? `每天 ${clockOf(record.time)}` : `Daily ${clockOf(record.time)}`;
		case "weekly": {
			const days = weekdaysText(record.weekdays, zh);
			return zh ? `每周${days} ${clockOf(record.time)}` : `Weekly ${days} ${clockOf(record.time)}`;
		}
		case "cron":
			return `Cron ${String(record.expression ?? "")}`;
		default:
			return String(record.kind ?? "");
	}
}

/**
 * @param prompt - stored reminder text.
 * @returns one collapsed line, bounded for a list row.
 */
function previewOf(prompt) {
	const text = String(prompt ?? "").replace(/\s+/g, " ").trim();
	return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS - 1)}…` : text;
}

/**
 * The stored record without its catalog extras, ready to send back as `expected`
 * on an update. Built field by field so an unknown entry never leaks
 * `sessionId` / `status` / `lastDelivery` into the compare-and-update check.
 *
 * @param entry - catalog entry or stored record.
 * @returns a `ScheduleRecord`-shaped plain object.
 */
export function recordOf(entry) {
	const source = entry !== null && typeof entry === "object" ? entry : {};
	const record = {
		id: String(source.id ?? ""),
		kind: String(source.kind ?? ""),
		title: typeof source.title === "string" ? source.title : "",
		prompt: typeof source.prompt === "string" ? source.prompt : "",
		scheduledAt: typeof source.scheduledAt === "string" ? source.scheduledAt : "",
	};
	if (typeof source.afterSeconds === "number") record.afterSeconds = source.afterSeconds;
	if (typeof source.everySeconds === "number") record.everySeconds = source.everySeconds;
	if (typeof source.time === "string") record.time = source.time;
	if (typeof source.timeZone === "string") record.timeZone = source.timeZone;
	if (typeof source.expression === "string") record.expression = source.expression;
	if (Array.isArray(source.weekdays)) record.weekdays = source.weekdays.filter((day) => Number.isInteger(day));
	return record;
}

/**
 * Flatten one `ScheduleCatalogEntry` into the row the panel renders.
 *
 * Every field is optional in practice: a hand-edited or older record must not
 * break the panel, so each read is defensive and the result is always complete.
 *
 * @param entry - catalog entry (`ScheduleRecord` + session binding + status).
 * @returns the panel row.
 */
export function summarizeSchedule(entry) {
	const record = entry !== null && typeof entry === "object" ? entry : {};
	const status = record.status === "inactive" ? "inactive" : "active";
	const scheduledAt = typeof record.scheduledAt === "string" ? record.scheduledAt : "";
	return {
		id: String(record.id ?? ""),
		title: typeof record.title === "string" ? record.title : "",
		kind: String(record.kind ?? ""),
		status,
		frequency: frequencyOf(record, true),
		frequencyEn: frequencyOf(record, false),
		timeZone: typeof record.timeZone === "string" ? record.timeZone : "",
		scheduledAt,
		/** Only an active task has a next target; an inactive one keeps its last. */
		nextRunAt: status === "active" ? scheduledAt : "",
		sessionId: typeof record.sessionId === "string" ? record.sessionId : "",
		lastDeliveredAt:
			typeof record.lastDelivery?.deliveredAt === "string" ? record.lastDelivery.deliveredAt : "",
		prompt: previewOf(record.prompt),
		/** Full instruction, for the editor (the row itself keeps the bounded preview). */
		promptText: typeof record.prompt === "string" ? record.prompt : "",
		/** Compare-and-update snapshot; the panel sends it back unchanged. */
		record: recordOf(record),
	};
}

/**
 * Read the built-in Schedule catalog, tolerating a composition without it.
 *
 * @param {() => object | undefined} getSchedule - resolves the live service.
 * @returns {Promise<{available: boolean, tasks: object[], error?: string}>}
 */
export async function readSchedules(getSchedule) {
	let service;
	try {
		service = typeof getSchedule === "function" ? getSchedule() : undefined;
	} catch {
		service = undefined;
	}
	if (service === null || service === undefined || typeof service.catalog !== "function") {
		return { available: false, tasks: [] };
	}
	try {
		let timer;
		const timeout = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error("reading the built-in schedule catalog timed out")), CATALOG_TIMEOUT_MS);
			if (typeof timer?.unref === "function") timer.unref();
		});
		let entries;
		try {
			entries = await Promise.race([service.catalog(), timeout]);
		} finally {
			clearTimeout(timer);
		}
		const tasks = (Array.isArray(entries) ? entries : []).map(summarizeSchedule);
		tasks.sort((left, right) => {
			if (left.status !== right.status) return left.status === "active" ? -1 : 1;
			const leftAt = Date.parse(left.nextRunAt || left.scheduledAt || "") || 0;
			const rightAt = Date.parse(right.nextRunAt || right.scheduledAt || "") || 0;
			return leftAt - rightAt;
		});
		return { available: true, tasks };
	} catch (error) {
		return {
			available: true,
			tasks: [],
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
