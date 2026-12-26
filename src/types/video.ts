/** Type de média pris en charge dans l'onglet Favoris de TikTok. */
export type FavoriteMediaType = "video" | "photo";

/** État de traitement d'une vidéo au cours de la session courante. */
export type VideoProcessingStatus = "idle" | "removing" | "removed" | "failed";

/**
 * Représentation normalisée d'une vidéo favorite détectée dans le DOM TikTok.
 * L'identifiant `id` est l'identifiant numérique TikTok extrait de l'URL, ce qui
 * reste stable malgré la virtualisation ou les re-renders React de TikTok.
 */
export interface FavoriteVideo {
  id: string;
  authorHandle: string;
  mediaType: FavoriteMediaType;
  url: string;
  thumbnailUrl: string | null;
  description: string;
  /** Confirmé comme appartenant à la grille active des favoris de l'utilisateur connecté. */
  verifiedInFavoritesGrid: boolean;
  detectedAt: number;
  status: VideoProcessingStatus;
  lastError?: string;
}

