/** Prefer prose over fenced examples, but keep code-only notes recognizable. */
export function noteExcerpt(content: string): string {
  const sections = content.slice(0, 4096).split(/^ {0,3}(?:`{3,}|~{3,}).*$/gm);
  const prose = sections
    .filter((_, index) => index % 2 === 0)
    .join(" ")
    .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*(?:\)|$)/g, "$1")
    .replace(/<\/?[a-z][^>]*>|`+|\*\*|~~/gi, "")
    .trim();
  const text =
    prose || sections.filter((_, index) => index % 2 === 1).join(" ");
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > 180
    ? `${chars.slice(0, 179).join("").trimEnd()}…`
    : chars.join("");
}
