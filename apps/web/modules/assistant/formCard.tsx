"use client";

import { Panel } from "@hostaria/design-system";
import type { ReactNode } from "react";
import { useData } from "@/lib/useData";
import { Waiting } from "@/lib/waiting";
import type { Desk } from "@/modules/hotels/desk";

/** A form inside the chat, filled from what the desk knows. */
export const FormCard = ({
  title,
  path,
  children,
}: {
  title: string;
  path: string;
  children: (desk: Desk) => ReactNode;
}) => {
  const desk = useData<Desk>(`${path}/desk`);
  return (
    <div className="animate-rise">
      <Panel title={title}>
        {desk.data ? (
          // Below what was said: brought into view once it has its fields.
          <div ref={(node) => node?.scrollIntoView?.({ block: "nearest" })}>
            {children(desk.data)}
          </div>
        ) : (
          <Waiting error={desk.error} />
        )}
      </Panel>
    </div>
  );
};
