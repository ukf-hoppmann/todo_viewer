import AddIcon from "@mui/icons-material/Add";
import CenterFocusStrongIcon from "@mui/icons-material/CenterFocusStrong";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import BlockIcon from "@mui/icons-material/Block";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import TreesIcon from "@mui/icons-material/AccountTree";
import DeleteIcon from "@mui/icons-material/DeleteOutlined";
import ScheduleIcon from "@mui/icons-material/Schedule";
import NotesIcon from "@mui/icons-material/StickyNote2Outlined";
import { Box, IconButton, InputBase, Typography } from "@mui/material";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo, useRef, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { statusColor } from "../backlog";
import { dropPosition, IconAction, ProgressRing } from "../../shared";
import { NODE_MIME, type BranchSource } from "./domain/branches";
import { markLook, nodeLook, type DropZone } from "./domain/tree";
import { useMapActions } from "./mapActions";
import { NODE_HEIGHT, NODE_WIDTH, type DropZones, type Side } from "./mindmapLayout";
import { mindmapTestIds } from "./testIds";

export type TopicData = { id: string; title: string; isRoot: boolean; hasChildren: boolean; isProject?: boolean; noAdd?: boolean; hasNotes?: boolean; version?: number; projectUid?: string; treeUid?: string; treeCount?: number; frameShared?: boolean; state?: string; accent?: string; mark?: string | null; total?: number; done?: number; open: boolean; selected: boolean; editing: boolean; dragging?: boolean; drop?: DropZone; zones?: DropZones };
export type TopicNode = Node<TopicData, "topic">;

/** The four sides an edge can leave or reach a node by; the id is the one `edgeSides` names. */
const SIDES: ReadonlyArray<[Side, Position]> = [
	["left", Position.Left],
	["right", Position.Right],
	["top", Position.Top],
	["bottom", Position.Bottom],
];
const HIDDEN_HANDLE = { opacity: 0, pointerEvents: "none" } as const;

/**
 * A node of the mind map: the title (an input while it is renamed), a mark when the node has notes, at the right edge the arrow that folds its
 * children, and above it, while pointer or focus are on the node, the actions "add child" and "trash". The root is
 * the project: it cannot be renamed or deleted. A node is dragged onto another one to move it with its branch: the
 * upper quarter of the target places it before, the lower quarter after, the middle below the target; the page says
 * whether a place is offered and marks it (`drop`); left of the root in the round arrangement before and after trade places, above and below it only the middle is offered (`zones`). A node with items shows a progress ring and their count; an
 * idea is dashed and hollow, a finished node dimmed (`nodeLook`). A marked node ("verworfen", "später") carries a
 * symbol; a discarded one is also struck through and dimmed more (`markLook`). A node has connections on all four sides, so
 * an edge can leave a parent and reach a child on any side (the map around the root puts children on all sides).
 */
export const MindmapNode = memo(function MindmapNode({ data }: NodeProps<TopicNode>) {
	const { id, title, isRoot, isProject = false, noAdd = false, hasChildren, hasNotes, version = 0, projectUid = "", treeUid = "", treeCount = 1, frameShared = false, state = "idea", accent, mark = null, total = 0, done = 0, open, selected, editing, dragging, drop, zones = "normal" } = data;
	const { t } = useTranslation("mindmap");
	const actions = useMapActions();
	const marked = isRoot ? markLook(null) : markLook(mark);
	const look = isRoot ? { dashed: false, hollow: false, dimmed: false, counts: false } : nodeLook(state, total);
	// Esc ends the edit; the blur that follows must not save it.
	const cancelled = useRef(false);
	const zoneOf = (event: DragEvent<HTMLElement>): DropZone => {
		const box = event.currentTarget.getBoundingClientRect();
		const zone = dropPosition(event.clientY - box.top, box.height);
		if (zones === "inside") return "inside";
		return zones === "flipped" && zone !== "inside" ? (zone === "before" ? "after" : "before") : zone;
	};
	return (
		<Box
			title={title}
			data-testid={mindmapTestIds.node(id)}
			data-selected={selected}
			data-state={isRoot ? undefined : state}
			data-mark={marked.icon}
			data-accent={accent}
			data-drop={drop}
			className={isRoot ? undefined : "nodrag nopan"}
			draggable={!isRoot && !isProject && !editing}
			onDragStart={(event) => {
				event.dataTransfer.setData("text/plain", id);
				// The map list takes the node to hang it over or transfer it (`BranchDialog`).
				const carried: BranchSource = { uid: id, version, title, project_uid: projectUid, tree_uid: treeUid };
				if (treeUid) event.dataTransfer.setData(NODE_MIME, JSON.stringify(carried));
				event.dataTransfer.effectAllowed = "move";
				actions.dragStart(id);
			}}
			onDragEnd={() => actions.dragEnd()}
			onDragOver={(event) => {
				if (!actions.dragOver(id, zoneOf(event))) return;
				event.preventDefault();
				event.dataTransfer.dropEffect = "move";
			}}
			onDragLeave={() => actions.dragLeave(id)}
			onDrop={(event) => {
				event.preventDefault();
				actions.drop(id, zoneOf(event));
			}}
			onDoubleClick={isRoot || isProject ? undefined : () => actions.startRename(id)}
			onContextMenu={isRoot || isProject ? undefined : (event) => {
				event.preventDefault();
				actions.openMenu(id, { top: event.clientY, left: event.clientX });
			}}
			data-shared={treeCount > 1 ? treeCount : undefined}
			sx={{
				position: "relative",
				width: NODE_WIDTH,
				height: NODE_HEIGHT,
				pl: 1.5,
				pr: 0.5,
				display: "flex",
				alignItems: "center",
				gap: 0.5,
				borderRadius: isRoot ? 1 : 4,
				border: "2px solid",
				borderColor: selected || isRoot || isProject || drop === "inside" ? "primary.main" : accent ? statusColor(accent) : frameShared && treeCount > 1 ? "secondary.main" : "divider",
				borderStyle: drop === "inside" || look.dashed ? "dashed" : "solid",
				bgcolor: selected || drop === "inside" ? "action.selected" : accent ? `${statusColor(accent)}33` : look.hollow ? "transparent" : "background.paper",
				opacity: dragging ? 0.5 : marked.dimmed ? 0.45 : look.dimmed ? 0.55 : 1,
				cursor: isRoot ? "default" : "pointer",
				"& .mindmap-node-actions": { visibility: "hidden" },
				"&:hover .mindmap-node-actions, &:focus-within .mindmap-node-actions": { visibility: "visible" },
			}}
		>
			{(drop === "before" || drop === "after") && (
				<Box
					data-testid={mindmapTestIds.dropLine(id, drop)}
					data-side={(drop === "before") !== (zones === "flipped") ? "top" : "bottom"}
					sx={{ position: "absolute", left: 0, right: 0, height: 3, borderRadius: 1, bgcolor: "primary.main", pointerEvents: "none", ...((drop === "before") !== (zones === "flipped") ? { top: -8 } : { bottom: -8 }) }}
				/>
			)}
			{!isRoot && SIDES.map(([id, position]) => <Handle key={`target-${id}`} type="target" id={id} position={position} style={HIDDEN_HANDLE} />)}
			{editing ? (
				<InputBase
					autoFocus
					fullWidth
					className="nodrag nopan"
					defaultValue={title}
					sx={{ fontSize: "0.875rem" }}
					onFocus={(event) => {
						cancelled.current = false;
						event.target.select();
					}}
					onClick={(event) => event.stopPropagation()}
					onDoubleClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => {
						if (event.key === "Enter") actions.commitTitle(id, (event.target as HTMLInputElement).value);
						if (event.key === "Escape") {
							cancelled.current = true;
							actions.cancelRename();
						}
					}}
					onBlur={(event) => {
						if (!cancelled.current) actions.commitTitle(id, event.target.value);
					}}
					inputProps={{ "data-testid": mindmapTestIds.titleInput(id), "aria-label": t("field.title") }}
				/>
			) : (
				<Typography variant="body2" noWrap sx={{ flexGrow: 1, minWidth: 0, fontWeight: isRoot || isProject ? 600 : 400, textDecoration: marked.strike ? "line-through" : "none" }}>
					{title}
				</Typography>
			)}
			{marked.icon && !editing && (
				<Box sx={{ display: "flex", flexShrink: 0 }} data-testid={mindmapTestIds.mark(id)} data-mark={marked.icon}>
					{marked.icon === "discarded" ? (
						<BlockIcon fontSize="small" color="error" titleAccess={t("mark.discarded")} />
					) : (
						<ScheduleIcon fontSize="small" color="info" titleAccess={t("mark.later")} />
					)}
				</Box>
			)}
			{look.counts && !editing && (
				<Box
					title={t("node.progress", { done, total })}
					sx={{ display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0, mr: 1 }}
				>
					<ProgressRing done={done} total={total} />
					<Typography variant="caption" color="text.secondary" data-testid={mindmapTestIds.count(id)}>
						{total}
					</Typography>
				</Box>
			)}
			{hasNotes && !editing && (
				<NotesIcon
					fontSize="small"
					color="action"
					titleAccess={t("node.hasNotes")}
					data-testid={mindmapTestIds.notesMark(id)}
					sx={{ flexShrink: 0 }}
				/>
			)}
			{hasChildren && !editing && (
				<Box className="nodrag nopan" sx={{ flexShrink: 0 }} onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
					<IconAction
						label={t(open ? "action.collapse" : "action.expand")}
						icon={open ? ChevronLeftIcon : ChevronRightIcon}
						onClick={() => actions.toggle(id)}
						testId={mindmapTestIds.toggle(id)}
					/>
				</Box>
			)}
			{!editing && (
				<Box
					className="mindmap-node-actions nodrag nopan"
					onClick={(event) => event.stopPropagation()}
					onDoubleClick={(event) => event.stopPropagation()}
					sx={{ position: "absolute", right: 8, bottom: "100%", display: "flex", bgcolor: "background.paper", border: 1, borderBottom: 0, borderColor: "divider", borderRadius: "8px 8px 0 0" }}
				>
					{treeCount > 1 && (
						<IconButton
							size="small"
							aria-label={t("shared.badge", { count: treeCount })}
							title={t("shared.badge", { count: treeCount })}
							onClick={(event) => actions.openTrees(id, event.currentTarget)}
							data-testid={mindmapTestIds.sharedBadge(id)}
							sx={{ borderRadius: 1, gap: 0.25 }}
						>
							<TreesIcon fontSize="small" />
							<Typography variant="caption">{treeCount}</Typography>
						</IconButton>
					)}
					{!isRoot && !isProject && (
						<IconButton size="small" aria-label={t("menu.open", { title })} onClick={(event) => actions.openMenu(id, event.currentTarget)} data-testid={mindmapTestIds.nodeMenuButton(id)}>
							<MoreVertIcon fontSize="small" />
						</IconButton>
					)}
					{!isRoot && <IconAction label={t("action.openAsRoot")} icon={CenterFocusStrongIcon} onClick={() => actions.openAsRoot(id)} testId={mindmapTestIds.openAsRoot(id)} />}
					{!noAdd && <IconAction label={t("action.add")} icon={AddIcon} onClick={() => actions.add(id)} testId={mindmapTestIds.add(id)} />}
					{!isRoot && !isProject && <IconAction label={t("action.remove")} icon={DeleteIcon} onClick={() => actions.remove(id)} testId={mindmapTestIds.remove(id)} />}
				</Box>
			)}
			{SIDES.map(([id, position]) => (
				<Handle key={`source-${id}`} type="source" id={id} position={position} style={HIDDEN_HANDLE} />
			))}
		</Box>
	);
});
