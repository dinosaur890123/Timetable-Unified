/**
 * Leaves with a full page load, so nothing about whoever was signed in stays in memory. For signing out and in. Everything else
 * uses the router.
 */
export const leaveFor = (path: string) => {
  window.location.assign(path);
};
