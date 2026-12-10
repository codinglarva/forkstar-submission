export type VisitStatus = "visited" | "want-to-try";

export interface PublicEvaluation {
  stars: 1 | 2 | 3 | 4 | 5;
  note: string | null;
}

export type ForkState =
  | { status: "signed-out" }
  | { status: "not-saved" }
  | { status: "saved"; savedAt: string };

export interface PlaceSummary {
  placeId: string;
  name: string;
  latitude: number;
  longitude: number;
}

export interface PublicPin extends PlaceSummary {
  address?: string | null;
  neighborhood?: string | null;
  visitStatus: VisitStatus;
  evaluation: PublicEvaluation | null;
  forkState: ForkState;
}

export interface PublicCollection {
  id: string;
  title: string;
  canAddPlace: boolean;
  pins: PublicPin[];
}

export interface CreateCollectionPlaceRequest {
  name: string;
  address: string;
  neighborhood?: string | null;
  latitude: number;
  longitude: number;
  confirmed: true;
}

export interface CreateCollectionPlaceResponse {
  placeId: string;
}

export interface CreateForkRequest {
  collectionId: string;
  placeId: string;
}

export interface ForkRecord {
  placeId: string;
  savedAt: string;
}

export interface SavedSpot extends ForkRecord {
  place: PlaceSummary | null;
}
