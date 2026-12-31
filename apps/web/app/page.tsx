"use client";

import { Loading, Panel } from "@hostaria/design-system";
import type { User } from "@/lib/api";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";

// TODO: Home must become a dashboard with the overall status of hostar.ia.
// Build it once there is data to show (hotels, rooms, reservations).
const HomePage = () => {
  const { data: user, error } = useData<User>("me");
  if (!user) return <Loading error={error} />;
  return (
    <Shell user={user} title={`Hello, ${user.name}`}>
      <Panel title="Who you are">
        <p>{user.name}</p>
        <p className="text-muted">{user.email}</p>
      </Panel>
    </Shell>
  );
};

export default HomePage;
