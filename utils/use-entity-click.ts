import type { BookRow, PersonRow } from "./catalog";
import {
  createContext,
  useContext,
  useCallback,
  Dispatch,
  SetStateAction,
} from "react";

// Query-only browsing state stays local. Next's native history integration
// keeps useSearchParams and back/forward in sync without refetching the page.
export function openEntity(preview: EntityPreview): ViewHistoryItem {
  const actualId = preview.id || ("title" in preview ? preview.title : "");
  const params = new URLSearchParams(window.location.search);
  const key = `${actualId}--${Date.now()}`;
  params.set("key", key);
  window.history.pushState(null, "", `?${params}`);
  return { id: key, actualId, preview };
}

export type EntityPreview =
  | (Pick<BookRow, "id" | "title"> & Partial<BookRow>)
  | (Pick<PersonRow, "id" | "full_name"> & Partial<PersonRow>);

export const EntityClickContext =
  createContext<(entity: EntityPreview) => void>(openEntity);
export const useEntityClick = () => useContext(EntityClickContext);

export type ViewHistoryItem = {
  id: string;
  actualId: string;
  preview?: EntityPreview;
};

export const useDetailViewClick = (
  setViewHistory: Dispatch<SetStateAction<ViewHistoryItem[]>>,
  viewHistory: ViewHistoryItem[],
  setIsNavigating: Dispatch<SetStateAction<boolean>>,
  setHoveredTabId: Dispatch<SetStateAction<string | null>>,
) =>
  useCallback(
    (view: ViewHistoryItem) => {
      setIsNavigating(true);
      setHoveredTabId(null);
      const params = new URLSearchParams(window.location.search);
      params.set("key", view.id);
      window.history.pushState(null, "", `?${params}`);
      setViewHistory(viewHistory.slice(0, viewHistory.indexOf(view) + 1));
      setTimeout(() => setIsNavigating(false), 50);
    },
    [setViewHistory, viewHistory, setIsNavigating, setHoveredTabId],
  );
