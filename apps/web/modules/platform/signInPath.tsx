const Step = ({ name, detail, active }: { name: string; detail: string; active: boolean }) => (
  <li
    className={`flex min-w-0 flex-1 items-center gap-item rounded-panel border p-group transition-colors ${
      active ? "border-action bg-action-tint" : "border-dashed border-line-strong"
    }`}
  >
    <span
      aria-hidden="true"
      className={`flex size-compact shrink-0 items-center justify-center rounded-full font-bold ${
        active ? "bg-action text-white" : "bg-ground text-muted"
      }`}
    >
      {active ? "✓" : "–"}
    </span>
    <span className="min-w-0">
      <b className="block">{name}</b>
      <span className="block text-muted">{detail}</span>
    </span>
  </li>
);

/** What stands between a stranger and this account, in the order it is asked. */
export const SignInPath = ({ on }: { on: boolean }) => (
  <ol aria-label="Steps to sign in" className="flex flex-col gap-near sm:flex-row sm:items-stretch">
    <Step name="Password" detail="Always asked" active />
    <li
      aria-hidden="true"
      className={`h-4 w-0.5 self-center sm:h-0.5 sm:w-6 ${on ? "bg-action" : "bg-line-strong"}`}
    />
    <Step name="Passkey" detail={on ? "Asked every time" : "Not asked"} active={on} />
  </ol>
);
