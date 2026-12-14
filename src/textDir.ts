// Text direction of the course language (#235): the UI stays LTR, only target-language text is set RTL.
// `dir` gets "rtl" for a right-to-left language and undefined for the rest, which leaves HTML's own LTR default.
const RTL = new Set(["ar", "fa", "he", "ur"]);

/** "rtl" for a right-to-left course language ("fa", "fa-IR", "ar_EG"), else undefined. */
export const dirOf = (iso?: string): "rtl" | undefined => {
  const code = iso?.toLowerCase().split(/[-_]/)[0];
  return code && RTL.has(code) ? "rtl" : undefined;
};
