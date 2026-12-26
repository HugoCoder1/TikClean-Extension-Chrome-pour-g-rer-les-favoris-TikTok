/** Retourne le libellé accordé au singulier ou au pluriel pour un nombre de vidéos. */
export function formatVideoCount(count: number): string {
  return count <= 1 ? `${count} vidéo` : `${count} vidéos`;
}

/** Formate un timestamp Unix en date/heure lisible en français. */
export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(timestamp));
}

/** Formate une durée en millisecondes en texte court (ex. `1,8 s` ou `2 min 15 s`). */
export function formatDuration(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs < 1000) {
    return `${safeMs} ms`;
  }
  const totalSeconds = Math.round(safeMs / 100) / 10;
  if (totalSeconds < 60) {
    return `${totalSeconds.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

/** Tronque proprement une description de vidéo pour les listes d'erreurs ou résumés. */
export function truncateText(text: string, maxLength = 72): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

