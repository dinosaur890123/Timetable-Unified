/**
 * Leaves with a full page load, so nothing about whoever was signed in stays in memory. For signing out and in. Everything else
 * uses the router.
 */
export const leaveFor = (path: string) => {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- see above
  window.location.assign(path);
};
