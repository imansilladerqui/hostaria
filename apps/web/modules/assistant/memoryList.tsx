"use client";

import type { Memory } from "./memoryCard";

/** Everything remembered about whoever is looking, each removable. */
export const MemoryList = ({
  memories,
  disabled,
  onRemove,
}: {
  memories: Memory[];
  disabled: boolean;
  onRemove: (memory: Memory) => void;
}) => (
  <section aria-label="Memory" className="flex flex-col gap-near border-t border-line pt-group">
    <h2 className="font-display font-semibold">Memory</h2>
    {memories.length === 0 ? (
      <p className="text-small text-muted">Ask hostar.ia to remember how you like things.</p>
    ) : null}
    <ul className="flex flex-col gap-tight">
      {memories.map((memory) => (
        <li key={memory.id} className="flex items-center gap-near border-l-2 border-line pl-item">
          <span className="min-w-0 flex-1 break-words py-near text-small text-subtle">
            {memory.note}
          </span>
          <button
            type="button"
            aria-label={`Forget: ${memory.note}`}
            disabled={disabled}
            onClick={() => onRemove(memory)}
            className="flex size-compact shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink disabled:opacity-50"
          >
            <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);
