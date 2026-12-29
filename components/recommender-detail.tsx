import type { PersonDetail } from "@/utils/catalog";
import { X, BookOpen, Tag, ChevronLeft, User, Link } from "lucide-react";
import { useState } from "react";
import { useEntityClick } from "../utils/use-entity-click";

type Recommendation = PersonDetail["recommendations"][number];

type RecommenderDetailProps = {
  recommender: Partial<Omit<PersonDetail, "recommendations">> & {
    full_name: string;
    recommendations?: (Pick<Recommendation, "id" | "title"> & Partial<Recommendation>)[];
  };
  children?: React.ReactNode;
  onClose?: () => void;
  onBackdropClick?: () => void;
  isHovered?: boolean;
  isTopIndex?: boolean;
  isNavigating?: boolean;
};

export default function RecommenderDetail({
  recommender,
  children,
  onClose,
  onBackdropClick,
  isHovered = false,
  isTopIndex = false,
  isNavigating = false,
}: RecommenderDetailProps) {
  const [showAllRecommendations, setShowAllRecommendations] = useState(false);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && onBackdropClick) {
      onBackdropClick();
    }
  };

  const handleEntityClick = useEntityClick();

  return (
    <div
      className="fixed inset-0 z-20 bg-transparent"
      onClick={handleBackdropClick}
    >
      <div
        className={`absolute right-0 top-0 bottom-0 w-full md:w-1/2 ${
          isHovered ? "bg-accent" : "bg-background"
        } border-border md:border-l ${
          isNavigating ? "" : "transition-colors duration-300 ease-in-out"
        }`}
      >
        {isTopIndex && <div className="overflow-auto h-full">
          <div className="sticky top-0 bg-background pt-8 px-12 md:pt-16">
            <button
              onClick={onClose}
              className="absolute top-8 left-4 md:hidden text-muted-foreground transition-colors duration-200 md:hover:text-text"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={onClose}
              className="absolute top-4 right-4 hidden md:block text-muted-foreground transition-colors duration-200 md:hover:text-text"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="space-y-2 pb-8">
              <div className="space-y-2">
                <h1 className="text-2xl font-base text-text">
                  {recommender?.full_name}
                </h1>
                {recommender.recommendations && (
                  <p className="text-muted-foreground text-lg">
                    {recommender.recommendations.length} recommendation
                    {recommender.recommendations.length === 1 ? "" : "s"}
                  </p>
                )}
              </div>

              {/* Recommender metadata */}
              <div className="flex justify-between items-center pt-4">
                {recommender?.type && (
                  <div className="flex items-center gap-2 text-text">
                    <Tag className="w-4 h-4 text-muted-foreground" />
                    <span>{recommender.type}</span>
                  </div>
                )}
                {recommender?.url && (
                  <div className="flex items-center gap-2">
                    <Link className="w-4 h-4 text-muted-foreground" />
                    <a
                      href={recommender.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-text transition-colors duration-200 md:hover:underline"
                    >
                      View Website
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="px-12 pb-16">
            <div className="space-y-4">
              {/* Recommender description */}
              {recommender?.description && (
                <div className="space-y-2">
                  <h2 className="text-base text-text font-bold">About</h2>
                  <p className="text-text whitespace-pre-line leading-relaxed">
                    {recommender.description}
                  </p>
                </div>
              )}
              {recommender.recommendations && <div className="space-y-2">
                <h2 className="text-base text-text font-bold">
                  Recommendations
                </h2>
                <div className="text-text space-y-4">
                  {recommender?.recommendations
                    ?.slice(0, showAllRecommendations ? undefined : 3)
                    .map((book) => (
                      <div
                        key={book.id}
                        className="flex items-start gap-3 bg-accent/50 p-2 cursor-pointer transition-colors duration-200 md:hover:bg-accent"
                        onClick={() => {
                          handleEntityClick(book);
                        }}
                      >
                        <BookOpen className="w-5 h-5 mt-0.5 text-muted-foreground shrink-0" />
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-text">
                              {book.title}{book.author && ` by ${book.author}`}
                              {book.source && <> (via{" "}
                              {book.source_link ? (
                                <a
                                  href={book.source_link}
                                  onClick={(event) => event.stopPropagation()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-text md:hover:underline"
                                >
                                  {book.source}
                                </a>
                              ) : (
                                <span>{book.source}</span>
                              )}
                              )</>}
                            </span>
                          </div>
                          {book.genre && (
                            <div className="text-sm text-muted-foreground">
                              {book.genre.join(", ")}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
                {recommender?.recommendations?.length > 3 && (
                  <button
                    onClick={() =>
                      setShowAllRecommendations(!showAllRecommendations)
                    }
                    className="w-full p-2 text-muted-foreground transition-colors duration-200 md:hover:text-text md:hover:underline"
                  >
                    {showAllRecommendations
                      ? "Show less"
                      : `Show ${(recommender?.recommendations?.length || 0) - 3} more`}
                  </button>
                )}
              </div>}
              {children}

              {/* Similar recommenders (combined) */}
              {(!!recommender.related_recommenders?.length || !!recommender.similar_recommenders?.length) && (
                <div className="space-y-2">
                  <h2 className="text-base text-text font-bold">
                    Similar People
                  </h2>
                  <div className="space-y-4">
                    {Object.values(
                      [...(recommender?.similar_recommenders || []).map(r => ({
                        id: r.person_id,
                        full_name: r.full_name,
                        type: r.type,
                        similarity: r.similarity
                      })), 
                      ...(recommender?.related_recommenders || [])].reduce<Record<string, {
                        id: string;
                        full_name: string;
                        type: string;
                        similarity?: number;
                        _shared_count?: number;
                      }>>((acc, curr) => {
                        if (curr.id in acc) {
                          acc[curr.id] = {
                            ...acc[curr.id],
                            ...curr,
                            similarity: 'similarity' in curr ? curr.similarity : acc[curr.id].similarity,
                            _shared_count: '_shared_count' in curr ? curr._shared_count : acc[curr.id]._shared_count
                          };
                        } else {
                          acc[curr.id] = {
                            id: curr.id,
                            full_name: curr.full_name,
                            type: curr.type,
                            ...('similarity' in curr ? { similarity: curr.similarity } : {}),
                            ...('_shared_count' in curr ? { _shared_count: curr._shared_count } : {})
                          };
                        }
                        return acc;
                      }, {})
                    )
                      .sort((a, b) => a.full_name.localeCompare(b.full_name))
                      .map((person) => (
                        <div
                          key={person.id}
                          className="flex items-start gap-3 bg-accent/50 p-2 cursor-pointer transition-colors duration-200 md:hover:bg-accent"
                          onClick={() => {
                            handleEntityClick(person);
                          }}
                        >
                          <User className="w-5 h-5 mt-0.5 text-muted-foreground shrink-0" />
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-text">
                                {person.full_name} ({person.type})
                              </span>
                            </div>
                            <div className="text-sm text-muted-foreground space-y-0.5">
                              {person._shared_count !== undefined && (
                                <div>{person._shared_count} shared recommendation{person._shared_count === 1 ? "" : "s"}</div>
                              )}
                              {person.similarity !== undefined && (
                                <div>{person.similarity.toFixed(2)} similarity</div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>}
      </div>
    </div>
  );
}
