type PendingPathReader = () => string | undefined;

let readPendingPath: PendingPathReader = () => undefined;

/**
 * The search-url rewrite is debounced, so it can run after the user has
 * asked to leave. React Router does not change window.location until that
 * navigation finishes, and a later navigate() aborts it. The router
 * publishes the destination as soon as the navigation starts.
 */
export const registerPendingPath = (read: PendingPathReader) => {
  readPendingPath = read;
  return () => {
    if (readPendingPath === read) readPendingPath = () => undefined;
  };
};

export const canRewriteSearchUrl = (
  searchPath: string,
  currentPath: string = window.location.pathname
) => {
  const path = readPendingPath() ?? currentPath;
  return path.includes(searchPath);
};
