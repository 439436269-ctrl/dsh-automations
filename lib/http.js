/**
 * The plugin's small JSON API, consumed by the sidebar panel.
 *
 * Routes are registered through `ctx.connection.fetch`, the host's
 * authenticated `/api` bridge: the composition has already checked the session
 * cookie and the Host/Origin fence before a handler runs, so this module only
 * parses bodies, maps errors and answers with plain `Response` objects.
 *
 * @module dsh-automations/http
 */

import { homedir } from "node:os";

import { ACTION_CATALOG, normalizeRule, RuleError, summarizeAction, summarizeTrigger, TRIGGER_CATALOG } from "./model.js";
import { readSchedules, recordOf } from "./schedule-view.js";
import { localDay } from "./util.js";
import { VERSION } from "./version.js";

/** Route prefix shared by every endpoint. */
const BASE = "/api/dsh-automations";

/** Request body ceiling (a rule is tiny; this only stops abuse). */
const MAX_BODY = 1_000_000;

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

/**
 * @param {unknown} body - JSON payload.
 * @param {number} status - status code.
 * @returns {Response}
 */
function json(body, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

/**
 * Read one already-buffered JSON body.
 *
 * @param {Request} request - bridge request.
 * @returns {Promise<object>}
 */
async function readJsonBody(request) {
	const text = (await request.text()).trim();
	if (text === "") return {};
	if (text.length > MAX_BODY) throw new RuleError("body_too_large", "请求体太大");
	const parsed = JSON.parse(text);
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new RuleError("bad_body", "请求体必须是 JSON 对象");
	return parsed;
}

/**
 * The catalog as the panel should render it: the shell timeout field advertises
 * the *effective* cap (`settings.maxShellTimeoutMs`), not the absolute ceiling,
 * so the number input and the save-time clamp agree.
 *
 * @param {object} [settings] - resolved plugin settings.
 * @returns {{triggers: Array<object>, actions: Array<object>}}
 */
function catalogView(settings) {
	const cap = Number.isSafeInteger(settings?.maxShellTimeoutMs) ? settings.maxShellTimeoutMs : undefined;
	if (cap === undefined) return { triggers: TRIGGER_CATALOG, actions: ACTION_CATALOG };
	return {
		triggers: TRIGGER_CATALOG,
		actions: ACTION_CATALOG.map((entry) => {
			if (entry.type !== "shell") return entry;
			return {
				...entry,
				fields: entry.fields.map((field) => {
					if (field.key !== "timeoutMs") return field;
					const hint = `最长 ${cap}ms（插件配置 maxShellTimeoutMs）`;
					const hintEn = `Up to ${cap}ms (plugin config maxShellTimeoutMs)`;
					return { ...field, max: cap, default: Math.min(field.default, cap), hint, hintEn };
				}),
			};
		}),
	};
}

/**
 * Build the panel view.
 *
 * @param {{store: object, engine: {busy: Function}, hub: {bootedAt: string}, settings: object}} parts - live pieces.
 * @returns {object}
 */
export function buildView({ store, engine, hub, settings }) {
	const rules = store.list().map((rule) => ({
		...rule,
		triggerSummary: summarizeTrigger(rule.trigger, "zh"),
		triggerSummaryEn: summarizeTrigger(rule.trigger, "en"),
		actionSummary: summarizeAction(rule.action, "zh"),
		actionSummaryEn: summarizeAction(rule.action, "en"),
	}));
	const runs = store.listRuns(40);
	const today = localDay(new Date());
	return {
		version: VERSION,
		now: new Date().toISOString(),
		bootedAt: hub.bootedAt,
		stateDir: store.dir,
		/** Prefill for a new shell rule's working directory. */
		defaultCwd: settings?.defaultCwd !== undefined && settings.defaultCwd !== "" ? settings.defaultCwd : homedir(),
		rules,
		runs,
		stats: {
			total: rules.length,
			enabled: rules.filter((rule) => rule.enabled !== false).length,
			runsToday: runs.filter((run) => {
				const at = Date.parse(run.at ?? "");
				return Number.isFinite(at) && localDay(new Date(at)) === today;
			}).length,
			lastRunAt: runs[0]?.at ?? null,
			busy: engine.busy(),
		},
		catalog: catalogView(settings),
	};
}

/**
 * Register every route on the authenticated API bridge.
 *
 * @param {{ctx: object, store: object, engine: object, hub: object, settings: object, log: object, getSchedule?: () => object | undefined}} options
 * @returns {() => void} disposer for all routes.
 */
export function registerRoutes({ ctx, store, engine, hub, settings, log, getSchedule }) {
	const bridge = ctx.get("connection")?.fetch;
	if (bridge === undefined || typeof bridge.register !== "function") {
		log?.warn?.("[dsh-automations] connection.fetch unavailable; panel API disabled");
		return () => {};
	}
	const disposers = [];

	/**
	 * Register one endpoint.
	 *
	 * @param {string} path - absolute path under `/api`.
	 * @param {string[]} methods - accepted methods.
	 * @param {(body: object, request: Request) => Promise<{status?: number, body: unknown}>} handler - business logic.
	 */
	const route = (path, methods, handler) => {
		const dispose = bridge.register({
			path,
			methods,
			requestBody: "buffered",
			fetch: async (request) => {
				try {
					const body = (request.method ?? "GET").toUpperCase() === "GET" ? {} : await readJsonBody(request);
					const result = await handler(body, request);
					return json({ ok: true, value: result.body }, result.status ?? 200);
				} catch (error) {
					if (error instanceof RuleError) return json({ ok: false, error: { code: error.code, message: error.message } }, 400);
					if (error instanceof SyntaxError) return json({ ok: false, error: { code: "bad_json", message: "请求体不是合法 JSON" } }, 400);
					const message = error instanceof Error ? error.message : String(error);
					log?.warn?.(`[dsh-automations] api ${path}: ${message}`);
					return json({ ok: false, error: { code: "internal", message } }, 500);
				}
			},
		});
		if (typeof dispose === "function") disposers.push(dispose);
	};

	const view = async () => ({
		...buildView({ store, engine, hub, settings }),
		/** Read-only summary of DSH's built-in「自动化任务」tasks. */
		schedules: await readSchedules(getSchedule),
		/** One-page mode: the panel presents itself as 自动化任务. */
		mergedPage: settings.mergedPage === true,
	});

	route(`${BASE}/config`, ["GET"], async () => ({
		body: {
			sidebarVisible: settings.sidebarVisible !== false,
			mergedPage: settings.mergedPage === true,
		},
	}));

	route(`${BASE}/state`, ["GET"], async () => ({ body: await view() }));

	route(`${BASE}/rules`, ["POST"], async (body) => {
		const rule = store.upsert(body.rule ?? body);
		return { body: { rule, state: await view() } };
	});

	route(`${BASE}/rules/delete`, ["POST"], async (body) => {
		const id = String(body.id ?? "");
		const removed = store.remove(id);
		return { body: { removed, id, state: await view() } };
	});

	route(`${BASE}/rules/toggle`, ["POST"], async (body) => {
		const id = String(body.id ?? "");
		const rule = store.setEnabled(id, body.enabled !== false);
		if (rule === undefined) throw new RuleError("rule_not_found", `规则不存在：${id}`);
		return { body: { rule, state: await view() } };
	});

	route(`${BASE}/run`, ["POST"], async (body) => {
		const id = String(body.id ?? "");
		const rule = store.get(id);
		if (rule === undefined) throw new RuleError("rule_not_found", `规则不存在：${id}`);
		const run = await engine.submit(rule, { kind: "manual" }, { force: true });
		return { body: { run, state: await view() } };
	});

	route(`${BASE}/test`, ["POST"], async (body) => {
		const draft = normalizeRule({ ...(body.rule ?? {}), id: "draft", enabled: true }, { previous: null, maxShellTimeoutMs: settings.maxShellTimeoutMs });
		const run = await engine.submit(draft, { kind: "manual", draft: true }, { force: true, draft: true });
		return { body: { run } };
	});

	route(`${BASE}/runs`, ["GET"], async (body, request) => {
		const url = new URL(request.url, "http://localhost");
		const limit = Number(url.searchParams.get("limit") ?? 40);
		return { body: { runs: store.listRuns(Number.isSafeInteger(limit) ? Math.min(200, Math.max(1, limit)) : 40) } };
	});

	/**
	 * Resolve the built-in Schedule service or fail with a panel-readable error.
	 *
	 * @returns the live service.
	 */
	const scheduleService = () => {
		let service;
		try {
			service = getSchedule?.();
		} catch {
			service = undefined;
		}
		if (service === undefined || service === null || typeof service.catalog !== "function") {
			throw new RuleError("schedule_unavailable", "内置 Schedule 服务不可用");
		}
		return service;
	};

	/**
	 * Find one built-in task by id inside its original Session binding.
	 *
	 * @param service - the Schedule service.
	 * @param id - task id from the panel.
	 * @param sessionId - original session binding from the panel.
	 * @returns the catalog entry.
	 */
	const findEntry = async (service, id, sessionId) => {
		const entries = await service.catalog();
		const entry = (Array.isArray(entries) ? entries : []).find(
			(candidate) => String(candidate?.id ?? "") === id && String(candidate?.sessionId ?? "") === sessionId,
		);
		if (entry === undefined) throw new RuleError("schedule_not_found", `内置任务不存在：${id}`);
		return entry;
	};

	// Management of built-in tasks from the merged page. The panel never sends a
	// stored record: the host reads the catalog first, so the compare-and-update
	// snapshot is always the authoritative one.
	route(`${BASE}/schedules/delete`, ["POST"], async (body) => {
		const service = scheduleService();
		const id = String(body.id ?? "");
		const sessionId = String(body.sessionId ?? "");
		const entry = await findEntry(service, id, sessionId);
		const result = await service.delete({ sessionId: entry.sessionId, id: entry.id });
		return { body: { result, state: await view() } };
	});

	route(`${BASE}/schedules/update`, ["POST"], async (body) => {
		const service = scheduleService();
		const id = String(body.id ?? "");
		const sessionId = String(body.sessionId ?? "");
		const entry = await findEntry(service, id, sessionId);
		const request = { sessionId: entry.sessionId, id: entry.id, expected: recordOf(entry) };
		if (typeof body.title === "string") request.title = body.title;
		if (typeof body.prompt === "string") request.prompt = body.prompt;
		if (body.change !== null && typeof body.change === "object") request.change = body.change;
		const result = await service.update(request);
		return { body: { result, state: await view() } };
	});

	return () => {
		for (const dispose of disposers.splice(0)) {
			try {
				dispose();
			} catch {
				/* already withdrawn */
			}
		}
	};
}
