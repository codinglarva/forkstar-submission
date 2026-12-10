import Link from "next/link";
import type { Ref } from "react";

import type { PublicPin, VisitStatus } from "@/lib/contracts";

export type ForkSubmission = "saving" | "saved" | "sign-in" | "error";

export function VisitLabel({ status }: { status: VisitStatus }) {
  return (
    <span className="visit-label" data-visit={status}>
      <span className="visit-dot" aria-hidden="true" />
      {status === "visited" ? "작성자가 다녀온 곳" : "작성자가 가보고 싶은 곳"}
      <span lang="en">{status === "visited" ? "Visited by the author" : "Author wants to try"}</span>
    </span>
  );
}

export function PinDetail({
  pin,
  index,
  collectionId,
  headingRef,
  resumedFork,
  submission,
  onFork,
  onClose,
}: {
  pin: PublicPin;
  index?: number;
  collectionId: string;
  headingRef: Ref<HTMLHeadingElement>;
  resumedFork: boolean;
  submission: ForkSubmission | undefined;
  onFork: () => void;
  onClose: () => void;
}) {
  const saved = submission === "saved" || pin.forkState.status === "saved";
  const signedOut = submission === "sign-in" || pin.forkState.status === "signed-out";
  const saving = submission === "saving";
  const evaluation = pin.visitStatus === "visited" ? pin.evaluation : null;
  const hasStars = evaluation && Number.isInteger(evaluation.stars) && evaluation.stars >= 1 && evaluation.stars <= 5;
  const signInQuery = new URLSearchParams({ collectionId, placeId: pin.placeId });

  return (
    <section className="card pin-detail" id="pin-details" aria-labelledby="pin-heading">
      <div className="detail-topline">
        <div className="pin-detail-heading">
          {index !== undefined && (
            <span className="spot-number pin-detail-number" aria-hidden="true">{index}</span>
          )}
          <h2 id="pin-heading" ref={headingRef} tabIndex={-1}>{pin.name}</h2>
        </div>
        <button type="button" className="close-button" onClick={onClose} aria-label="식당 상세 닫기 / Close restaurant details">×</button>
      </div>
      <VisitLabel status={pin.visitStatus} />
      {(pin.address || pin.neighborhood) && <p className="pin-note">{pin.address || pin.neighborhood}</p>}
      {hasStars && (
        <div className="pin-evaluation">
          <p className="detail-label">작성자 별점 <span className="english" lang="en">Map author’s rating</span></p>
          <p className="pin-rating">
            <span className="rating-stars" aria-hidden="true">{"★".repeat(evaluation.stars)}</span>
            <span><span className="sr-only">별점 / Rating </span>{evaluation.stars} / 5</span>
          </p>
          {evaluation.note?.trim() && <p className="pin-note">{evaluation.note}</p>}
        </div>
      )}
      <div className="fork-actions">
        {saved ? (
          <>
            <div className="fork-message" role="status">
              <strong>{submission === "saved" ? "내 목록에 저장했어요." : "이미 내 목록에 있어요."}</strong>
              <span className="english" lang="en">{submission === "saved" ? "Saved to your list." : "Already in your list."}</span>
            </div>
            <Link href="/saved" className="button button-fork">
              내 목록 보기 <span lang="en">View my list</span>
            </Link>
          </>
        ) : (
          <>
            {signedOut ? (
              <div className="fork-message" role="status">
                <span>로그인 후 이 식당으로 돌아와 저장할 수 있어요.</span>
                <span className="english" lang="en">You’ll return here to save this restaurant after signing in.</span>
              </div>
            ) : resumedFork && !submission ? (
              <div className="fork-message" role="status">
                <span>로그인했어요. 이제 이 식당을 저장할 수 있어요.</span>
                <span className="english" lang="en">You’re signed in. You can now save this restaurant.</span>
              </div>
            ) : null}
            {submission === "error" && (
              <div className="fork-message fork-error" role="alert">
                <span>저장하지 못했어요. 다시 시도해 주세요.</span>
                <span className="english" lang="en">Couldn’t save this restaurant. Try again.</span>
              </div>
            )}
            {signedOut ? (
              <a className="button button-fork" href={`/auth/sign-in?${signInQuery}`}>
                Google로 로그인 <span lang="en">Sign in with Google</span>
              </a>
            ) : (
              <button className="button button-fork" type="button" disabled={saving} onClick={onFork}>
                {saving ? "저장 중…" : "내 목록에 저장"}
                <span lang="en">{saving ? "Saving…" : "Save to my list"}</span>
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
