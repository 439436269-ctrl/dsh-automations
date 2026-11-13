/**
 * Browser-half check without a browser: load the bundle with a stubbed module
 * loader, then run `apply` against a fake slot registry.
 *
 * Covers the one thing the panel cannot show on its own — whether
 * `sidebarVisible: false` really withdraws the rail entry — plus the
 * fail-open path when the config endpoint is unreachable.
 */

import assert from "node:assert/strict";

const loaded = [];
const tags = [];

Object.defineProperty(globalThis, "navigator", { value: { language: "zh-CN" }, configurable: true });
globalThis.document = {
	documentElement: { lang: "zh-CN" },
	querySelector: () => null,
	createElement: () => ({ dataset: {}, textContent: "" }),
	head: { appendChild: (tag) => tags.push(tag) },
	hidden: false,
};
globalThis.window = {
	__ModuleLoader__: { load: (spec) => loaded.push(spec) },
	localStorage: { getItem: () => null, setItem: () => {} },
	setTimeout,
	clearTimeout,
	confirm: () => true,
};

const React = {
	createElement: (type, props, ...children) => ({ type, props, children }),
	Fragment: Symbol("Fragment"),
	useCallback: (fn) => fn,
	useEffect: () => {},
	useMemo: (fn) => fn(),
	useRef: (value) => ({ current: value }),
	useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
};

await import("../lib/client.js");

assert.equal(loaded.length, 1, "the bundle registers exactly one module");
assert.equal(loaded[0].id, "dsh-automations");
const client = loaded[0].factory((name) => {
	if (name === "react") return React;
	throw new Error(`unexpected require(${name})`);
});
assert.equal(typeof client.apply, "function");

/** @param {string} name - injected slot name. @returns {{registered: object[], disposed: object[], ctx: object}} */
function registry(name) {
	const registered = [];
	const disposed = [];
	const ctx = {
		locale: { getSnapshot: () => ({ active: "zh-CN" }) },
		slots: {
			inject: (slot, factory) => {
				factory();
				return () => {};
			},
			register: (options, component) => {
				const entry = { slot: options.name, options, component };
				registered.push(entry);
				return () => disposed.push(entry);
			},
		},
	};
	return { registered, disposed, ctx, name };
}

/**
 * @param {() => Promise<object>} respond - fetch stub.
 * @returns {Promise<{registered: object[], disposed: object[]}>}
 */
async function applyWith(respond) {
	const { registered, disposed, ctx } = registry();
	globalThis.fetch = async () => respond();
	client.apply(ctx);
	await new Promise((resolve) => setTimeout(resolve, 5));
	return { registered, disposed };
}

{
	const { registered, disposed } = await applyWith(async () => ({ ok: true, json: async () => ({ ok: true, value: { sidebarVisible: true } }) }));
	assert.ok(registered.some((entry) => entry.slot === "main"), "the page is registered");
	assert.ok(registered.some((entry) => entry.slot === "sidebar.panellist"), "the rail entry is registered by default");
	assert.equal(disposed.length, 0, "nothing is withdrawn when the flag is on");
	assert.ok(tags.length === 1, "the panel stylesheet is injected once");
}

{
	const { registered, disposed } = await applyWith(async () => ({ ok: true, json: async () => ({ ok: true, value: { sidebarVisible: false } }) }));
	assert.ok(registered.some((entry) => entry.slot === "main"), "the page survives a hidden rail");
	assert.ok(
		disposed.some((entry) => entry.slot === "sidebar.panellist"),
		"the rail entry is withdrawn when sidebarVisible is false",
	);
}

{
	const { registered, disposed } = await applyWith(async () => {
		throw new Error("offline");
	});
	assert.ok(registered.some((entry) => entry.slot === "sidebar.panellist"), "a failed config read fails open");
	assert.equal(disposed.length, 0, "a failed config read withdraws nothing");
}

console.log("PASS: client bundle loads, registers both slots and honours sidebarVisible");

{
	const { ScheduleCard, fmtNext, shortSession } = client.__test__;
	const card = ScheduleCard({
		task: {
			id: "schedule-1",
			title: "每日检查",
			status: "active",
			frequency: "每天 08:00",
			frequencyEn: "Daily 08:00",
			nextRunAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
			prompt: "检查夜间任务",
			sessionId: "session-0123456789abcdef",
			lastDeliveredAt: "",
			timeZone: "Asia/Shanghai",
		},
	});
	const text = JSON.stringify(card);
	for (const expected of ["每日检查", "每天 08:00", "已开启", "检查夜间任务", "会话 …6789abcdef", "Asia/Shanghai", "3 小时"]) {
		assert.ok(text.includes(expected), `the scheduled row shows "${expected}"`);
	}

	const inactive = JSON.stringify(ScheduleCard({ task: { id: "s", title: "停用", status: "inactive", frequency: "一次性", frequencyEn: "One-shot", nextRunAt: "", prompt: "", sessionId: "", lastDeliveredAt: "", timeZone: "" } }));
	assert.ok(inactive.includes("已停止"), "an inactive row explains that it no longer delivers");
	assert.ok(inactive.includes("（无指令）"), "an empty prompt still gets a placeholder");

	assert.equal(fmtNext("2000-01-01T00:00:00.000Z"), "已逾期");
	assert.equal(fmtNext(""), "");
	assert.equal(shortSession("session-0123456789abcdef"), "…6789abcdef");
	assert.equal(shortSession(""), "");
}

console.log("PASS: the scheduled task row renders both languages' fields and degrades on missing data");
