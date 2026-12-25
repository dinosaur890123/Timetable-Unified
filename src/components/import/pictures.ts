/** Addresses for pictures held in memory, one for each, let go of together when importing's over. */
const urls = new Map<Blob, string>();
let letGo: ReturnType<typeof setTimeout> | undefined;

export const urlOf = (blob: Blob): string => {
  let url = urls.get(blob);
  if (!url) urls.set(blob, (url = URL.createObjectURL(blob)));
  return url;
};

/** For an effect: keeps them for as long as something's using them. */
export const holdUrls = () => {
  clearTimeout(letGo);
  return () => {
    letGo = setTimeout(() => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    }, 1000);
  };
};
