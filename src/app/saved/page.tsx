"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { SavedSpot } from "@/lib/contracts";

type SavedListState =
  | { status: "loading" | "signed-out" | "error" }
  | { status: "loaded"; spots: SavedSpot[] };

const savedDate = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeZone: "Asia/Seoul",
});

export default function SavedPage() {
  const [state, setState] = useState<SavedListState>({ status: "loading" });
  const [requestVersion, setRequestVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSavedSpots() {
      try {
        const response = await fetch("/api/forks", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (response.status === 401) {
          setState({ status: "signed-out" });
          return;
        }

        if (!response.ok) throw new Error("Could not load saved spots");

        const spots: SavedSpot[] = await response.json();
        if (!Array.isArray(spots)) throw new Error("Invalid saved spots response");

        if (!controller.signal.aborted) setState({ status: "loaded", spots });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void loadSavedSpots();
    return () => controller.abort();
  }, [requestVersion]);

  function retry() {
    setState({ status: "loading" });
    setRequestVersion((version) => version + 1);
  }

  return (
    <section className="saved-page" aria-labelledby="saved-title">
      <header className="saved-heading">
        <h1 id="saved-title">
          내 목록 <span className="english" lang="en">My list</span>
        </h1>
      </header>

      <div aria-busy={state.status === "loading"} aria-live="polite">
        {state.status === "loading" && (
          <div className="card saved-state">
            <p>
              목록을 불러오는 중이에요.
              <span className="english" lang="en">Loading your list…</span>
            </p>
          </div>
        )}

        {state.status === "error" && (
          <div className="card saved-state">
            <h2>
              목록을 불러오지 못했어요.
              <span className="english" lang="en">Couldn’t load your list.</span>
            </h2>
            <button className="button button-secondary" type="button" onClick={retry}>
              다시 시도 <span lang="en">Try again</span>
            </button>
          </div>
        )}

        {state.status === "signed-out" && (
          <div className="card saved-state">
            <h2>
              저장한 식당을 보려면 로그인하세요.
              <span className="english" lang="en">Sign in to see your saved restaurants.</span>
            </h2>
            <a className="button button-fork" href="/auth/sign-in">
              <span>Google로 로그인</span>
              <span lang="en">Sign in with Google</span>
            </a>
          </div>
        )}

        {state.status === "loaded" && (state.spots.length ? (
          <ul className="saved-list" role="list">
            {state.spots.map((spot) => (
              <li className="card saved-spot" key={spot.placeId}>
                <div className="saved-spot-copy">
                  <h2>
                    {spot.place ? spot.place.name : (
                      <>
                        더 이상 공개되지 않는 장소
                        <span className="english" lang="en">Place no longer public</span>
                      </>
                    )}
                  </h2>
                </div>
                <p className="saved-date">
                  <span className="sr-only">저장한 날짜 <span lang="en">Saved on</span></span>
                  <time dateTime={spot.savedAt}>{savedDate.format(new Date(spot.savedAt))}</time>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="card saved-state">
            <h2>
              아직 저장한 식당이 없어요.
              <span className="english" lang="en">You haven’t saved any restaurants yet.</span>
            </h2>
            <Link className="button button-fork" href="/">
              공개 지도에서 식당 고르기 <span lang="en">Choose a spot on the map</span>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
