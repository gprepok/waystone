/** Reload the app from the files (after a library is upgraded or restored); replaceable in tests. */
export const page = {
  reload: () => window.location.reload(),
};
