import type { ReactNode } from "react";
import { Users } from "lucide-react";
import { Card } from "../../components/card";
import type { AnyRecord } from "../../types";
import { ShareAdoptionButton } from "../adoption-share/share-adoption-button";
import { getAdoptionInterestCount } from "./adoption-interest-count";
import { getAnimalGradient, getAnimalPhotos, isAdoptionHighlighted } from "./adoption-model";
import { AdoptionPhotoCarousel } from "./adoption-photo-carousel";

interface AdoptionAnimalCardProps {
  animal: AnyRecord;
  // The panel places the name on the photo. The public gallery places it in the footer.
  showName?: boolean;
  showNameInFooter?: boolean;
  shareable?: boolean;
  onPhotoClick: (index: number, trigger: HTMLButtonElement) => void;
  onPhotoIndexChange?: (index: number) => void;
  // With it, the count of interested people opens them.
  onInterestsClick?: (trigger: HTMLButtonElement) => void;
  // The main action of the card, under the line of interested people.
  children?: ReactNode;
}

// One animal for adoption, the same card on the public home and in the adoption panel: the photos on top, who is interested and
// the share link, then the action of each screen.
export function AdoptionAnimalCard({
  animal, showName = false, showNameInFooter = false, shareable = false, onPhotoClick, onPhotoIndexChange, onInterestsClick, children,
}: AdoptionAnimalCardProps) {
  const name = String(animal.name || animal.animal_name || "Animal").trim();
  const interestCount = getAdoptionInterestCount(animal);
  const interestLabel = `${interestCount} interessado${interestCount === 1 ? "" : "s"}`;
  const interestClassName = interestCount > 0 ? "adoption-interest-count has-interest" : "adoption-interest-count";
  return (
    <Card
      as="article"
      className={`adoption-animal-card tw:grid tw:grid-rows-[1fr_auto] tw:overflow-hidden tw:shadow-sm tw:motion-safe:transition-shadow tw:hover:shadow-md${isAdoptionHighlighted(animal) ? " is-highlighted" : ""}`}
    >
      <div className={`adoption-animal-photo ${getAnimalGradient(animal)}`}>
        <AdoptionPhotoCarousel
          photos={getAnimalPhotos(animal)}
          startIndex={animal.mainPhotoIndex || 0}
          name={name}
          fallbackClassName={getAnimalGradient(animal)}
          fallbackIconSize={24}
          deferOtherPhotos
          onIndexChange={onPhotoIndexChange}
          onPhotoClick={onPhotoClick}
        />
        {showName && (
          <span className="tw:pointer-events-none tw:absolute tw:left-2 tw:top-2 tw:z-[3] tw:max-w-[calc(100%-1rem)] tw:truncate tw:rounded-full tw:bg-slate-900/45 tw:px-2.5 tw:py-1 tw:text-xs tw:font-semibold tw:text-white tw:backdrop-blur-sm">
            {name}
          </span>
        )}
      </div>
      <div className="adoption-animal-footer">
        {showNameInFooter && <h3 className="public-adoption-card-name">{name}</h3>}
        <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
          {onInterestsClick ? (
            <button
              type="button"
              className={`${interestClassName} tw:cursor-pointer tw:border-0 tw:bg-transparent tw:p-0 tw:hover:underline`}
              aria-label={`Ver ${interestLabel} em ${name}`}
              onClick={(event) => onInterestsClick(event.currentTarget)}
            >
              <Users size={13} aria-hidden="true" />
              {interestLabel}
            </button>
          ) : (
            <span className={interestClassName}>
              <Users size={13} aria-hidden="true" />
              {interestLabel}
            </span>
          )}
          {shareable && <ShareAdoptionButton animal={animal} />}
        </div>
        {children}
      </div>
    </Card>
  );
}
