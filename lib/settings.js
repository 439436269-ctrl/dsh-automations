/**
 * Settings without the schema dependency: defaults plus the resolver. Kept
 * separate from `config.js` so tests can resolve settings without a live DSH
 * install (the schema module is only needed for the loader).
 *
 * @module dsh-automations/settings
 */

/**
 * Hard ceiling for a shell action timeout. The catalog advertises it so the
 * panel's number input cannot go higher; `maxShellTimeoutMs` config can only
 * lower the effective limit, never raise it past this.
 */
export const MAX_SHELL_TIMEOUT_MS = 86_400_000;

/** Code-side defaults, mirrored by the `Config` schema in `./config.js`. */
export const DEFAULTS = Object.freeze({
	enabled: true,
	stateDir: "",
	maxRunHistory: 200,
	maxOutputChars: 8000,
	defaultTimeoutMs: 120000,
	/** Longest a single shell action may run; one hour fits overnight scans, still stops a runaway loop. */
	maxShellTimeoutMs: 3_600_000,
	/** Working directory for shell actions whose rule leaves `cwd` empty; "" = user home. */
	defaultCwd: "",
	startupDelayMs: 2000,
	tickSeconds: 15,
	promptEnabled: true,
	promptOrder: 62,
	/** Show the rail glyph in the left sidebar; the page, tools and API stay either way. */
	sidebarVisible: true,
	/** One-page mode: the built-in schedule UI is disabled and this page is named 自动化任务. */
	mergedPage: false,
});

/**
 * A safe positive integer, or `fallback`.
 *
 * @param value - raw value.
 * @param fallback - value used when the input is not a positive safe integer.
 * @returns the resolved integer.
 */
function positiveInteger(value, fallback) {
	const number = Number(value);
	return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

/**
 * The shell timeout cap: a positive integer no larger than {@link MAX_SHELL_TIMEOUT_MS},
 * otherwise the default.
 *
 * @param value - raw value.
 * @param fallback - value used when the input is invalid.
 * @returns the resolved cap.
 */
function shellTimeoutCap(value, fallback) {
	const number = Number(value);
	if (!Number.isSafeInteger(number) || number < 1000) return fallback;
	return Math.min(number, MAX_SHELL_TIMEOUT_MS);
}

/**
 * Resolve user configuration into the plain settings object the plugin uses.
 *
 * @param raw - the loader-supplied config (possibly undefined).
 * @returns resolved settings.
 */
export function resolveConfig(raw) {
	const config = raw === null || typeof raw !== "object" ? {} : raw;
	const startupDelay = Number(config.startupDelayMs);
	return {
		enabled: config.enabled !== false,
		stateDir: typeof config.stateDir === "string" ? config.stateDir.trim() : "",
		maxRunHistory: positiveInteger(config.maxRunHistory, DEFAULTS.maxRunHistory),
		maxOutputChars: positiveInteger(config.maxOutputChars, DEFAULTS.maxOutputChars),
		defaultTimeoutMs: positiveInteger(config.defaultTimeoutMs, DEFAULTS.defaultTimeoutMs),
		maxShellTimeoutMs: shellTimeoutCap(config.maxShellTimeoutMs, DEFAULTS.maxShellTimeoutMs),
		defaultCwd: typeof config.defaultCwd === "string" ? config.defaultCwd.trim() : "",
		startupDelayMs: Number.isSafeInteger(startupDelay) && startupDelay >= 0 ? startupDelay : DEFAULTS.startupDelayMs,
		tickSeconds: positiveInteger(config.tickSeconds, DEFAULTS.tickSeconds),
		promptEnabled: config.promptEnabled !== false,
		promptOrder: Number.isSafeInteger(Number(config.promptOrder)) ? Number(config.promptOrder) : DEFAULTS.promptOrder,
		sidebarVisible: config.sidebarVisible !== false,
		mergedPage: config.mergedPage === true,
	};
}
