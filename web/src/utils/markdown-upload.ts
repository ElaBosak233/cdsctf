export const uploadMarkerPattern = /!\[Uploading\]\(upload:[\w-]{10}\)/g;

export function hasPendingImageUpload(content: string) {
  return content.search(uploadMarkerPattern) !== -1;
}
