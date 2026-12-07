export function fileTone(ext: string): string {
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) {
    return "image";
  }
  if (["pdf", "doc", "docx", "txt", "md", "rtf", "xls", "xlsx"].includes(ext)) {
    return "doc";
  }
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) {
    return "archive";
  }
  if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) {
    return "video";
  }
  if (["mp3", "wav", "flac", "ogg"].includes(ext)) {
    return "audio";
  }
  return "other";
}
