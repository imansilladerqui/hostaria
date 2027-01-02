"use client";

import { useData } from "@/lib/useData";
import { Waiting } from "@/lib/waiting";
import type { Added } from "./importForm";

/** Everything one import brought in: what was new, and the file as it arrived. */
export const ImportRecord = ({ path }: { path: string }) => {
  const record = useData<{ added: Added; content: string | null }>(path);
  if (!record.data) return <Waiting error={record.error} />;
  const { added, content } = record.data;
  return (
    <div className="grid gap-group">
      {Object.entries(added)
        .filter(([, names]) => names.length > 0)
        .map(([what, names]) => (
          <div key={what}>
            <h3 className="font-semibold capitalize">New {what}</h3>
            <p className="wrap-anywhere" translate="no">
              {names.join(", ")}
            </p>
          </div>
        ))}
      {content === null ? (
        <p className="text-muted">The file was removed: its guests no longer have to be kept.</p>
      ) : (
        <div>
          <h3 className="font-semibold">The file</h3>
          <pre className="max-h-64 overflow-auto rounded-panel bg-ground p-item text-caption">
            {content}
          </pre>
        </div>
      )}
    </div>
  );
};
