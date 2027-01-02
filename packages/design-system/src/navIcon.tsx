const ICONS = {
  home: ["M3 11l9-7 9 7", "M5 10v10h14V10", "M10 20v-6h4v6"],
  ai: ["M12 3q1.6 7.4 9 9q-7.4 1.6-9 9q-1.6-7.4-9-9q7.4-1.6 9-9z"],
  planning: [
    "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
    "M3 10h18",
    "M8 3v4",
    "M16 3v4",
  ],
  bookings: [
    "M3 18V6",
    "M3 14h18v4",
    "M21 14v-2a3 3 0 0 0-3-3h-7v5",
    "M7 11.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  ],
  checkIn: ["M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4", "M10 17l5-5-5-5", "M15 12H3"],
  guests: [
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1",
    "M16 3.5a4 4 0 0 1 0 7",
    "M18 14.5a6 6 0 0 1 4 5.5v1",
  ],
  settings: [
    "M4 7h10",
    "M18 7h2",
    "M16 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    "M4 17h2",
    "M10 17h10",
    "M8 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  ],
  admins: ["M12 3l8 3v6c0 5-3.4 7.7-8 9-4.6-1.3-8-4-8-9V6z", "M9 12l2 2 4-4"],
  traces: ["M4 6h10", "M8 12h10", "M6 18h8", "M4 12h.01", "M20 6h.01"],
  activity: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7v5l3 2"],
  signOut: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  collapse: ["M11 17l-5-5 5-5", "M18 17l-5-5 5-5"],
};

export type NavIconName = keyof typeof ICONS;

export const NavIcon = ({ name, className = "" }: { name: NavIconName; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    width={20}
    height={20}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    {ICONS[name].map((path) => (
      <path key={path} d={path} />
    ))}
  </svg>
);
