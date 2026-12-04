import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SyncPreview } from "../../../../../../client/src/plugins/workspace/api";
import { SyncDialog } from "../../../../../../client/src/plugins/workspace/SyncDialog";
import { workspaceTestIds as ids } from "../../../../../../client/src/plugins/workspace/testIds";
import { fakeWorkspaceBackend, project } from "../../../../../helpers/client/fakeWorkspaceBackend";
import { renderWorkspace } from "../../../../../helpers/client/renderWorkspace";

afterEach(cleanup);

const mirrored = project("p1", "Viewer", 1, { mirror_enabled: true, mirror_folder: "/work/viewer" });
const entry = (fields: Record<string, unknown>, refs: Record<string, string[]> = {}) => ({ label: "TASK-001", kind: "task", fields, refs });

const preview = (extra: Partial<SyncPreview> = {}): SyncPreview => ({
	project: "p1",
	direction: "both",
	state: "conflicts",
	token: "tok-1",
	transfers: [
		{ key: "u9", kind: "task", label: "TASK-009", target: "files", action: "create" },
		{ key: "u8", kind: "story", label: "STORY-002", target: "database", action: "update" },
	],
	conflicts: [
		{ key: "u1", kind: "task", label: "TASK-001", conflict: "both_changed", database: entry({ status: "Open", title: "T" }), files: entry({ status: "Completed", title: "T" }), recommendation: "none", reason: "both_changed" },
		{ key: "u2", kind: "task", label: "TASK-002", conflict: "both_changed", database: entry({ priority: "Normal" }), files: entry({ priority: "Urgent" }), recommendation: "none", reason: "both_changed" },
		{ key: "u3", kind: "task", label: "TASK-003", conflict: "deleted_in_files", database: entry({ title: "Weg" }), files: null, recommendation: "none", reason: "" },
	],
	skipped: [],
	not_imported: [],
	...extra,
});

async function renderDialog(options: Parameters<typeof fakeWorkspaceBackend>[0] = {}, onClose = () => {}) {
	const backend = fakeWorkspaceBackend({ projects: [mirrored], syncPreview: preview(), ...options });
	await renderWorkspace(<SyncDialog project={mirrored} onClose={onClose} />, { backend });
	await screen.findByTestId(ids.syncConflict(options.syncPreview?.conflicts[0]?.key ?? "u1"));
	return backend;
}

const executeBody = (backend: ReturnType<typeof fakeWorkspaceBackend>) => backend.calls("POST", "core/sync/p1/execute")[0]!.body;

describe("SyncDialog explains a conflict", () => {
	const spec = (content: string) => ({ label: "STORY-086_spec_nsfw.md", kind: "document", fields: { kind: "spec", content }, refs: { item: ["STORY-086"] } });
	const renamed = {
		key: "d1",
		kind: "document",
		label: "STORY-086_spec_nsfw.md",
		conflict: "deleted_in_files",
		database: spec("# Spec\nzeile eins"),
		files: null,
		database_changed: false,
		files_changed: null,
		synced_at: "2026-10-22T13:42:00+00:00",
		renamed_to: { key: "d2", label: "STORY-086_spec_sensibel.md", similarity: 0.95 },
		recommendation: "files",
		reason: "renamed",
	} as const;

	it("shows origin, context, the rename partner and a recommendation that is not preselected", async () => {
		await renderDialog({ syncPreview: preview({ conflicts: [renamed] }) });
		const card = await screen.findByTestId(ids.syncConflict("d1"));

		expect(screen.getByTestId(ids.syncOrigin("d1")).textContent).toContain("Die Datenbank ist seit dem letzten Abgleich unverändert.");
		expect(screen.getByTestId(ids.syncOrigin("d1")).textContent).toContain("Letzter Abgleich dieses Eintrags");
		expect(screen.getByTestId(ids.syncContext("d1")).textContent).toBe("Spec zu STORY-086");
		expect(screen.getByTestId(ids.syncRename("d1")).textContent).toContain("STORY-086_spec_sensibel.md (95 % gleich)");
		expect(screen.getByTestId(ids.syncRecommended("d1", "files"))).toBeTruthy();
		expect(screen.queryByTestId(ids.syncRecommended("d1", "database"))).toBeNull();
		expect(card.textContent).toContain("Der Eintrag existiert unter neuem Namen weiter");
		expect((screen.getByTestId(ids.syncChoice("d1", "files")) as HTMLInputElement).checked).toBe(false);
		expect(screen.queryByTestId(ids.syncValue("d1", "database", "kind"))).toBeNull();
		expect(screen.queryByTestId(ids.syncValue("d1", "database", "item"))).toBeNull();
	});

	it("shows a text that exists on both sides as a line diff", async () => {
		const both = { ...renamed, key: "d3", conflict: "both_changed", database: spec("a\nb\nalt"), files: spec("a\nb\nneu"), renamed_to: null, recommendation: "none", reason: "both_changed" };
		await renderDialog({ syncPreview: preview({ conflicts: [both as never] }) });
		const diff = await screen.findByTestId(ids.syncDiff("d3", "content"));

		expect(diff.textContent).toContain("−alt");
		expect(diff.textContent).toContain("+neu");
		expect(screen.queryByTestId(ids.syncWhitespaceOnly("d3", "content"))).toBeNull();
		expect(screen.queryByTestId(ids.syncValue("d3", "database", "content"))).toBeNull(); // der Text steht nur im Diff, nicht noch einmal in den Boxen
	});

	it("says so and writes out the empty line when only whitespace differs", async () => {
		const both = { ...renamed, key: "d4", conflict: "both_changed", database: spec("a\n\nb"), files: spec("a\n\n\nb"), renamed_to: null, recommendation: "none", reason: "both_changed" };
		await renderDialog({ syncPreview: preview({ conflicts: [both as never] }) });
		const diff = await screen.findByTestId(ids.syncDiff("d4", "content"));

		expect(screen.getByTestId(ids.syncWhitespaceOnly("d4", "content"))).toBeTruthy();
		expect(diff.textContent).toContain("+⏎ leere Zeile");
	});
});

describe("SyncDialog mit der Mindmap", () => {
	const side = (kind: string, fields: Record<string, unknown>, refs: Record<string, string[]> = {}, label: string | null = null) => ({ label, kind, fields, refs });
	const base = { recommendation: "none", reason: "both_changed" } as const;
	const mindmap = preview({
		transfers: [
			{ key: "n2", kind: "mindmap.node", label: "NODE-002", target: "files", action: "create" },
			{ key: "t9", kind: "mindmap.tree", label: null, target: "database", action: "update" },
		],
		conflicts: [
			{ ...base, key: "n1", kind: "mindmap.node", label: "NODE-001", conflict: "both_changed", database: side("mindmap.node", { title: "Idee", text: "alt", mark: null }, { items: ["TASK-001"] }, "NODE-001"), files: side("mindmap.node", { title: "Idee", text: "neu", mark: "later" }, { items: ["TASK-001"] }, "NODE-001") },
			{
				...base,
				key: "t1",
				kind: "mindmap.tree",
				label: null,
				conflict: "both_changed",
				database: side("mindmap.tree", { tree_kind: "free", name: "Ideen", depths: [0, 1, 0], removed: [] }, { nodes: ["NODE-001", "NODE-002", "NODE-003"] }),
				files: side("mindmap.tree", { tree_kind: "free", name: "Ideen", depths: [0, 0, 1], removed: [] }, { nodes: ["NODE-001", "NODE-003", "NODE-002"] }),
			},
			{ ...base, key: "d1", kind: "mindmap.document", label: "NODE-001_notes.md", conflict: "both_changed", database: side("mindmap.document", { kind: "notes", content: "a\nalt" }, { node: ["NODE-001"] }), files: side("mindmap.document", { kind: "notes", content: "a\nneu" }, { node: ["NODE-001"] }) },
		],
	});

	it("nennt Knoten, Map und Notiz mit lesbaren Namen und Feldnamen", async () => {
		await renderDialog({ syncPreview: mindmap });

		expect(screen.getByTestId(ids.syncConflict("n1")).textContent).toContain("Knoten NODE-001 · Idee · beide Seiten geändert");
		expect(screen.getByTestId(ids.syncValue("n1", "database", "text")).textContent).toContain("Text");
		expect(screen.getByTestId(ids.syncValue("n1", "files", "mark")).textContent).toContain("Markierung");
		expect(screen.getByTestId(ids.syncConflict("t1")).textContent).toContain("Map „Ideen“ · beide Seiten geändert");
		expect(screen.getByTestId(ids.syncContext("d1")).textContent).toBe("Notiz zu Knoten NODE-001");
		expect(screen.getByTestId(ids.syncConflict("d1")).textContent).toContain("NODE-001_notes.md · beide Seiten geändert");
		expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("in die Dateien · anlegen · Knoten NODE-002");
		expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("in die Datenbank · ändern · Mindmap-Baum");
	});

	it("zeigt die Ordnung des Baums als Diff einer Liste, nicht als JSON", async () => {
		await renderDialog({ syncPreview: mindmap });
		const diff = screen.getByTestId(ids.syncDiff("t1", "order"));

		expect(diff.textContent).toContain("NODE-002");
		expect(diff.textContent).toContain("−  NODE-002"); // eingerückt in der Datenbank
		expect(diff.textContent).toContain("+  NODE-002"); // eingerückt in den Dateien
		expect(screen.getByTestId(ids.syncDifference("t1", "order")).textContent).toContain("Ordnung");
		expect(screen.getByTestId(ids.syncConflict("t1")).textContent).not.toContain("[");
	});
});

describe("SyncDialog", () => {
	it("shows the conflicts first with the fields that differ, then the transfers", async () => {
		await renderDialog();

		expect(screen.getByTestId(ids.syncValue("u1", "database", "status")).textContent).toContain("Open");
		expect(screen.getByTestId(ids.syncValue("u1", "files", "status")).textContent).toContain("Completed");
		expect(screen.queryByTestId(ids.syncValue("u1", "database", "title"))).toBeNull(); // gleiche Felder bleiben weg
		expect(screen.getByTestId(ids.syncConflict("u3")).textContent).toContain("in den Dateien gelöscht");
		expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("in die Dateien · anlegen · TASK-009");
		expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("in die Datenbank · ändern · STORY-002");
		expect(screen.getByTestId(ids.syncState).textContent).toBe("Konflikte warten");
	});

	it("decides a conflict by choice and sends the token with the decisions", async () => {
		const backend = await renderDialog();

		fireEvent.click(screen.getByTestId(ids.syncChoice("u1", "files")));
		fireEvent.click(screen.getByTestId(ids.syncChoice("u2", "database")));
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await waitFor(() => expect(backend.calls("POST", "core/sync/p1/execute")).toHaveLength(1));
		expect(executeBody(backend)).toEqual({
			token: "tok-1",
			direction: "both",
			decisions: [
				{ uid: "u1", choice: "files" },
				{ uid: "u2", choice: "database" },
			],
			delete_missing: false,
		});
	});

	it("decides all conflicts at once, but a deletion stays for the owner to choose", async () => {
		const backend = await renderDialog();

		fireEvent.click(screen.getByTestId(ids.syncAll("files")));
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await waitFor(() => expect(backend.calls("POST", "core/sync/p1/execute")).toHaveLength(1));
		expect(executeBody(backend)).toMatchObject({ decisions: [{ uid: "u1", choice: "files" }, { uid: "u2", choice: "files" }], delete_missing: false });
		expect(screen.getByTestId(ids.syncConflict("u3")).textContent).toContain("gelöscht");
	});

	it("takes a deletion into the bulk button when the other side is unchanged, and says what was left out", async () => {
		const base = preview();
		const conflicts = base.conflicts.map((c) => (c.key === "u3" ? { ...c, database_changed: false } : c));
		conflicts.push({ key: "u4", kind: "task", label: "TASK-004", conflict: "deleted_in_files", database: entry({ title: "Bearbeitet" }), files: null, database_changed: true, recommendation: "none", reason: "" } as never);
		const backend = await renderDialog({ syncPreview: preview({ conflicts }) });

		fireEvent.click(screen.getByTestId(ids.syncAll("files")));
		expect(screen.getByTestId(ids.syncAllNote).textContent).toBe("3 gesetzt, 1 einzeln zu entscheiden.");
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await waitFor(() => expect(backend.calls("POST", "core/sync/p1/execute")).toHaveLength(1));
		expect(executeBody(backend)).toMatchObject({
			decisions: [{ uid: "u1", choice: "files" }, { uid: "u2", choice: "files" }, { uid: "u3", choice: "files" }],
			delete_missing: true,
		});
	});

	it("puts each side of a conflict into its own box, the missing side marked as deleted", async () => {
		await renderDialog();

		const database = screen.getByTestId(ids.syncSide("u3", "database"));
		const files = screen.getByTestId(ids.syncSide("u3", "files"));
		expect(database.textContent).toContain("Datenbank");
		expect(files.textContent).toContain("Dateien");
		expect(files.textContent).toContain("Gelöscht");
		expect(database.contains(screen.getByTestId(ids.syncChoice("u3", "database")))).toBe(true);
		expect(files.contains(screen.getByTestId(ids.syncChoice("u3", "files")))).toBe(true);
		expect(database.contains(screen.getByTestId(ids.syncChoice("u3", "files")))).toBe(false);
		expect(screen.getByTestId(ids.syncChoice("u3", "defer"))).toBeTruthy();
	});

	it("sends delete_missing only when a deleting choice was made for one conflict", async () => {
		const backend = await renderDialog();

		fireEvent.click(screen.getByTestId(ids.syncChoice("u3", "files")));
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await waitFor(() => expect(backend.calls("POST", "core/sync/p1/execute")).toHaveLength(1));
		expect(executeBody(backend)).toMatchObject({ decisions: [{ uid: "u3", choice: "files" }], delete_missing: true });
	});

	it("leaves conflicts out that were not decided and shows the result", async () => {
		const backend = await renderDialog({
			syncResult: { project: "p1", state: "conflicts", to_database: 1, to_files: 2, created: ["TASK-004"], conflicts_left: [{ key: "u2", kind: "task", label: "TASK-002", conflict: "both_changed", database: null, files: null, recommendation: "none", reason: "both_changed" }] },
		});

		fireEvent.click(screen.getByTestId(ids.syncChoice("u1", "database")));
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		const result = await screen.findByTestId(ids.syncResult);
		expect(result.textContent).toContain("1 in die Datenbank, 2 in die Dateien übertragen.");
		expect(result.textContent).toContain("Neu angelegt: TASK-004.");
		expect(result.textContent).toContain("1 Konflikt bleibt offen.");
		expect(executeBody(backend)).toMatchObject({ decisions: [{ uid: "u1", choice: "database" }] });
	});

	it("reloads the preview after a sync, so a decided conflict does not stay in the list", async () => {
		const backend = await renderDialog();
		const previews = () => backend.calls("GET", "core/sync/p1/preview").length;
		const before = previews();

		fireEvent.click(screen.getByTestId(ids.syncChoice("u1", "database")));
		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await screen.findByTestId(ids.syncResult);
		await waitFor(() => expect(previews()).toBe(before + 1));
	});

	it("reloads the preview with the other direction", async () => {
		const backend = await renderDialog();

		fireEvent.change(screen.getByTestId(ids.syncDirection), { target: { value: "to_files" } });

		await waitFor(() => expect(backend.calls("GET", "core/sync/p1/preview").some((call) => call.query.get("direction") === "to_files")).toBe(true));
	});

	it("shows the message of the server when the sync is refused, and reloads the preview when it is stale", async () => {
		let stale = true;
		const backend = await renderDialog({
			respond: ({ method, path }) => {
				if (method === "POST" && path.endsWith("/execute") && stale) {
					stale = false;
					return Response.json({ code: "sync_preview_stale", message: "Die Vorschau ist veraltet", details: {} }, { status: 409 });
				}
				return undefined;
			},
		});
		const loads = () => backend.calls("GET", "core/sync/p1/preview").length;
		const before = loads();

		fireEvent.click(screen.getByTestId(ids.syncExecute));

		await waitFor(() => expect(screen.getByTestId(ids.syncError).textContent).toBe("Die Vorschau ist veraltet"));
		await waitFor(() => expect(loads()).toBeGreaterThan(before));
	});

	it("shows a format error of the folder with file and line", async () => {
		const backend = fakeWorkspaceBackend({
			projects: [mirrored],
			respond: ({ path }) =>
				path.endsWith("/preview")
					? Response.json({ code: "invalid_value", message: "TODO.md:33: Priorität `High` gibt es nicht", details: { file: "TODO.md", line: 33 } }, { status: 422 })
					: undefined,
		});
		await renderWorkspace(<SyncDialog project={mirrored} onClose={() => {}} />, { backend });

		await waitFor(() => expect(screen.getByTestId(ids.syncError).textContent).toBe("TODO.md:33: Priorität `High` gibt es nicht"));
		expect((screen.getByTestId(ids.syncExecute) as HTMLButtonElement).disabled).toBe(true);
	});

	it("says so when there is nothing to transfer, and closes", async () => {
		let closed = false;
		const backend = fakeWorkspaceBackend({ projects: [mirrored], syncPreview: preview({ state: "in_sync", conflicts: [], transfers: [] }) });
		await renderWorkspace(<SyncDialog project={mirrored} onClose={() => (closed = true)} />, { backend });

		await waitFor(() => expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("Nichts zu übertragen."));
		fireEvent.click(screen.getByTestId(ids.syncClose));
		expect(closed).toBe(true);
	});

	it("tells how many new entries from the files this direction does not take over", async () => {
		const backend = fakeWorkspaceBackend({
			projects: [mirrored],
			syncPreview: preview({ conflicts: [], not_imported: [{ key: "n", kind: "task", label: null, target: "database", action: "create" }] }),
		});
		await renderWorkspace(<SyncDialog project={mirrored} onClose={() => {}} />, { backend });

		await waitFor(() => expect(screen.getByTestId(ids.syncTransfers).textContent).toContain("1 neue Einträge aus den Dateien"));
	});
});
