import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, File, Folder as FolderIcon, FolderPlus, MoreHorizontal } from "lucide-react";
import type { Folder, Test } from "@parakh/core";
import { cn } from "../../lib/utils";
import { useCreateFolder, useRenameFolder } from "../../lib/queries";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";

interface FolderTreeProps {
  folders: Folder[];
  tests: Test[];
}

interface TreeNode {
  folder: Folder;
  children: TreeNode[];
  tests: Test[];
}

function buildTree(folders: Folder[], tests: Test[], parentId: string | null): TreeNode[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .map((folder) => ({
      folder,
      children: buildTree(folders, tests, folder.id),
      tests: tests.filter((t) => t.folderId === folder.id),
    }));
}

function FolderRow({ node, depth }: { node: TreeNode; depth: number }) {
  const [open, setOpen] = React.useState(depth < 2);
  const [renaming, setRenaming] = React.useState(false);
  const [name, setName] = React.useState(node.folder.name);
  const navigate = useNavigate();
  const createFolder = useCreateFolder();
  const renameFolder = useRenameFolder();
  const hasChildren = node.children.length > 0 || node.tests.length > 0;

  return (
    <div>
      <div
        className="group flex items-center gap-1 rounded-md py-1 pr-1 hover:bg-subtle"
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex h-5 w-5 shrink-0 items-center justify-center text-ink-muted"
          aria-label={open ? "Collapse folder" : "Expand folder"}
        >
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} />
        </button>
        <FolderIcon className="h-4 w-4 shrink-0 text-ink-muted" />
        {renaming ? (
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              setRenaming(false);
              if (name.trim() && name !== node.folder.name) renameFolder.mutate({ id: node.folder.id, name: name.trim() });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="min-w-0 flex-1 rounded border border-accent bg-surface px-1 text-sm"
          />
        ) : (
          <button
            type="button"
            onDoubleClick={() => setRenaming(true)}
            className="min-w-0 flex-1 truncate text-left text-sm text-ink-primary"
          >
            {node.folder.name}
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="hidden h-5 w-5 items-center justify-center rounded text-ink-muted hover:bg-border/40 group-hover:flex">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => setRenaming(true)}>Rename</DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => createFolder.mutate({ name: "New folder", parentId: node.folder.id })}
            >
              New subfolder
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {open && hasChildren && (
        <div>
          {node.children.map((child) => (
            <FolderRow key={child.folder.id} node={child} depth={depth + 1} />
          ))}
          {node.tests.map((test) => (
            <button
              key={test.id}
              onClick={() => navigate(`/teacher/tests/${test.id}/edit`)}
              className="flex w-full items-center gap-2 rounded-md py-1 pr-1 text-left text-sm text-ink-secondary hover:bg-subtle hover:text-ink-primary"
              style={{ paddingLeft: `${(depth + 1) * 14 + 24}px` }}
            >
              <File className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span className="truncate">{test.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FolderTree({ folders, tests }: FolderTreeProps) {
  const createFolder = useCreateFolder();
  const navigate = useNavigate();
  const roots = folders.filter((f) => f.parentId === null);
  const rootFolder = roots[0];
  const tree = rootFolder ? buildTree(folders, tests, rootFolder.id) : [];
  const rootTests = rootFolder ? tests.filter((t) => t.folderId === rootFolder.id) : [];

  return (
    <div>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          {rootFolder?.name ?? "My tests"}
        </span>
        <button
          type="button"
          onClick={() => createFolder.mutate({ name: "New folder", parentId: rootFolder?.id ?? null })}
          className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink-primary"
          aria-label="New folder"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
      </div>
      {tree.map((node) => (
        <FolderRow key={node.folder.id} node={node} depth={0} />
      ))}
      {rootTests.map((test) => (
        <button
          key={test.id}
          onClick={() => navigate(`/teacher/tests/${test.id}/edit`)}
          className="flex w-full items-center gap-2 rounded-md py-1 pr-1 pl-5 text-left text-sm text-ink-secondary hover:bg-subtle hover:text-ink-primary"
        >
          <File className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          <span className="truncate">{test.title}</span>
        </button>
      ))}
    </div>
  );
}
