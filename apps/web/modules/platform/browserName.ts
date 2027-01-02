/** A readable name out of the browser's long identification string. */
export const browserName = (agent: string) => {
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Browser";
  const system = /Mac OS X|Macintosh/.test(agent)
    ? "Mac"
    : /Windows/.test(agent)
      ? "Windows"
      : /Android/.test(agent)
        ? "Android"
        : /iPhone|iPad/.test(agent)
          ? "iOS"
          : /Linux/.test(agent)
            ? "Linux"
            : undefined;
  // No words between them, so it reads the same in every language.
  return system ? `${browser} (${system})` : browser;
};
