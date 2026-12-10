"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { CreateForkRequest, ForkRecord, PublicCollection, PublicPin } from "@/lib/contracts";
import { CollectionPlaceEditor } from "./collection-place-editor";
import { type ForkSubmission, PinDetail, VisitLabel } from "./pin-detail";
import { RestaurantMap } from "./restaurant-map";
import { filterPublicPins, type ExternalSearchPlace, RestaurantSearch } from "./restaurant-search";

type CollectionState =
  | { status: "loading" | "unavailable" | "error" }
  | { status: "ready"; collection: PublicCollection };

function CollectionIntro({ title = "공개 지도", showGuide = false }: { title?: string; showGuide?: boolean }) {
  return (
    <header className="page-intro">
      <div className="page-intro-title">
        <h1>{title}</h1>
      </div>
      {showGuide && (
        <div className="page-intro-copy">
          <p className="intro-description">지도나 목록에서 식당을 골라 저장하세요.</p>
          <p className="english" lang="en">Pick a restaurant on the map or list, then save it.</p>
        </div>
      )}
    </header>
  );
}

export function CollectionLoading() {
  return (
    <div className="collection-page">
      <CollectionIntro />
      <section className="card view-state" role="status">
        <span className="loading-spinner" aria-hidden="true" />
        <h2>지도를 불러오고 있어요</h2>
        <p className="english" lang="en">Loading the map…</p>
      </section>
    </div>
  );
}

export function CollectionExplorer({ collectionId }: { collectionId: string }) {
  const query = useSearchParams();
  const requestedPin = query.get("pin")?.toLowerCase();
  const resumedFork = query.get("intent") === "fork";
  const [state, setState] = useState<CollectionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [submissions, setSubmissions] = useState<Record<string, ForkSubmission>>({});
  const [bouncedPlaceId, setBouncedPlaceId] = useState<string | null>(null);
  const [restaurantQuery, setRestaurantQuery] = useState("");
  const [previewPlace, setPreviewPlace] = useState<ExternalSearchPlace | null>(null);
  const [selectionRevision, setSelectionRevision] = useState(0);
  const pending = useRef(new Set<string>());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const pinTrigger = useRef<{ placeId: string; button: HTMLButtonElement } | null>(null);
  const focusOnSelection = useRef(false);
  const publishedPlace = useRef<string>(null);
  const collection = state.status === "ready" ? state.collection : null;
  const selectedPin = previewPlace ? undefined : collection?.pins.find((pin) => pin.placeId === requestedPin);

  const selectPin = useCallback((placeId: string, trigger?: HTMLButtonElement) => {
    pinTrigger.current = trigger ? { placeId, button: trigger } : null;
    setPreviewPlace(null);
    const url = new URL(window.location.href);
    if (url.searchParams.get("pin")?.toLowerCase() === placeId) {
      setSelectionRevision((revision) => revision + 1);
      headingRef.current?.focus();
      return;
    }
    focusOnSelection.current = true;
    url.searchParams.set("pin", placeId);
    url.searchParams.delete("intent");
    window.history.pushState(null, "", url);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCollection() {
      try {
        const response = await fetch(`/api/collections/${encodeURIComponent(collectionId)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 400 || response.status === 404) {
          setState({ status: "unavailable" });
          return;
        }
        if (!response.ok) {
          throw new Error("Collection request failed");
        }
        const payload = await response.json() as PublicCollection;
        if (!payload || typeof payload.id !== "string" || typeof payload.title !== "string" || !Array.isArray(payload.pins)) {
          throw new Error("Invalid collection response");
        }
        if (!controller.signal.aborted) {
          setState({ status: "ready", collection: payload });
          const addedPlaceId = publishedPlace.current;
          if (addedPlaceId && payload.pins.some((pin) => pin.placeId === addedPlaceId)) {
            publishedPlace.current = null;
            selectPin(addedPlaceId);
          }
        }
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void loadCollection();
    return () => controller.abort();
  }, [attempt, collectionId, selectPin]);

  useEffect(() => {
    if (selectedPin && (focusOnSelection.current || resumedFork)) {
      headingRef.current?.focus();
      focusOnSelection.current = false;
    }
  }, [resumedFork, selectedPin]);

  useEffect(() => {
    if (!bouncedPlaceId) return;
    const timeout = window.setTimeout(() => setBouncedPlaceId(null), 700);
    return () => window.clearTimeout(timeout);
  }, [bouncedPlaceId]);

  useEffect(() => {
    const dismissPreview = () => {
      setPreviewPlace(null);
      pinTrigger.current = null;
    };
    window.addEventListener("popstate", dismissPreview);
    return () => window.removeEventListener("popstate", dismissPreview);
  }, []);

  function reloadAfterPublishing(placeId: string) {
    publishedPlace.current = placeId;
    setRestaurantQuery("");
    setPreviewPlace(null);
    setAttempt((previous) => previous + 1);
  }

  function previewExternalPlace(place: ExternalSearchPlace) {
    setPreviewPlace(place);
    setSelectionRevision((revision) => revision + 1);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("pin") && !url.searchParams.has("intent")) return;
    url.searchParams.delete("pin");
    url.searchParams.delete("intent");
    window.history.pushState(null, "", url);
  }

  function closePin() {
    const url = new URL(window.location.href);
    url.searchParams.delete("pin");
    url.searchParams.delete("intent");
    window.history.pushState(null, "", url);
    const trigger = pinTrigger.current;
    pinTrigger.current = null;
    if (trigger && trigger.placeId === selectedPin?.placeId && trigger.button.isConnected) {
      trigger.button.focus();
    } else {
      const row = selectedPin ? document.getElementById(`spot-${selectedPin.placeId}`) : null;
      (row ?? searchInput.current)?.focus();
    }
  }

  async function forkPin(pin: PublicPin, publicCollectionId: string) {
    const { placeId } = pin;
    if (pin.forkState.status !== "not-saved" || submissions[placeId] === "saved" || pending.current.has(placeId)) {
      return;
    }

    pending.current.add(placeId);
    setSubmissions((previous) => ({ ...previous, [placeId]: "saving" }));
    try {
      const body: CreateForkRequest = { collectionId: publicCollectionId, placeId };
      const response = await fetch("/api/forks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        setSubmissions((previous) => ({ ...previous, [placeId]: "sign-in" }));
        return;
      }
      if (response.status !== 200) throw new Error("Fork request failed");

      const record = await response.json() as ForkRecord;
      if (record?.placeId !== placeId || typeof record.savedAt !== "string" || !Number.isFinite(Date.parse(record.savedAt))) {
        throw new Error("Invalid fork response");
      }

      setSubmissions((previous) => ({ ...previous, [placeId]: "saved" }));
      setBouncedPlaceId(placeId);
    } catch {
      setSubmissions((previous) => ({ ...previous, [placeId]: "error" }));
    } finally {
      pending.current.delete(placeId);
    }
  }

  if (state.status === "loading") return <CollectionLoading />;

  if (!collection) {
    const unavailable = state.status === "unavailable";
    return (
      <div className="collection-page">
        <CollectionIntro />
        <section className="card view-state" role="status">
          <span className="place-symbol" aria-hidden="true" />
          <h2>{unavailable ? "공개 지도를 열 수 없어요" : "지도를 불러오지 못했어요"}</h2>
          <p className="english" lang="en">
            {unavailable ? "This public map is unavailable." : "Couldn’t load the map."}
          </p>
          {unavailable ? (
            <>
              <p>공유받은 링크를 확인해 주세요.</p>
              <p className="english" lang="en">Please check the link you were given.</p>
            </>
          ) : (
            <button className="button button-fork" type="button" onClick={() => {
              setState({ status: "loading" });
              setAttempt((previous) => previous + 1);
            }}>
              다시 시도 <span lang="en">Try again</span>
            </button>
          )}
        </section>
      </div>
    );
  }

  const { pins: visiblePins, hasQuery } = filterPublicPins(collection.pins, restaurantQuery);

  return (
    <div className="collection-page">
      <CollectionIntro
        title={collection.title}
        showGuide={collection.pins.length > 0 && !selectedPin && !previewPlace}
      />
      <div className="collection-layout">
        <section className="map-card" aria-labelledby="restaurant-map-heading">
          <h2 id="restaurant-map-heading" className="sr-only">식당 지도 <span lang="en">Restaurant map</span></h2>
          <RestaurantMap
            pins={collection.pins}
            selectedPlaceId={selectedPin?.placeId ?? null}
            onSelect={selectPin}
            bouncedPlaceId={bouncedPlaceId}
            previewPlace={previewPlace}
            selectionRevision={selectionRevision}
          />
        </section>
        <div className="collection-rail">
          {selectedPin ? (
            <PinDetail
              pin={selectedPin}
              index={collection.pins.indexOf(selectedPin) + 1}
              collectionId={collection.id}
              headingRef={headingRef}
              resumedFork={resumedFork}
              submission={submissions[selectedPin.placeId]}
              onClose={closePin}
              onFork={() => void forkPin(selectedPin, collection.id)}
            />
          ) : requestedPin && !previewPlace ? (
            <section className="card unavailable-pin" aria-label="식당 상세 / Restaurant details" role="status">
              <div className="detail-topline">
                <h2>이 지도에서 식당을 찾을 수 없어요</h2>
                <button type="button" className="close-button" onClick={closePin} aria-label="안내 닫기 / Dismiss">×</button>
              </div>
              <p className="english" lang="en">This restaurant is unavailable on this map.</p>
            </section>
          ) : null}
          <section className="card spots-card" aria-labelledby="spot-list-heading">
            <div className="spots-card-header">
              <div>
                <h2 id="spot-list-heading">식당 목록</h2>
                <p className="english" lang="en">Restaurants</p>
              </div>
              <p className="spot-count" aria-live="polite">
                {visiblePins.length}곳
                <span className="sr-only" lang="en">{visiblePins.length === 1 ? "1 restaurant" : `${visiblePins.length} restaurants`}</span>
              </p>
            </div>
            {collection.canAddPlace === true && (
              <CollectionPlaceEditor collectionId={collection.id} onPublished={reloadAfterPublishing} />
            )}
            <RestaurantSearch
              query={restaurantQuery}
              hasQuery={hasQuery}
              inputRef={searchInput}
              onQueryChange={setRestaurantQuery}
              previewPlace={previewPlace}
              onPreview={previewExternalPlace}
              onDismissPreview={() => setPreviewPlace(null)}
            >
              {visiblePins.length ? (
                <ul className="spot-list">
                  {visiblePins.map((pin) => (
                    <li key={pin.placeId}>
                      <button
                        type="button"
                        id={`spot-${pin.placeId}`}
                        className="spot-select"
                        aria-pressed={pin.placeId === selectedPin?.placeId}
                        onClick={(event) => selectPin(pin.placeId, event.currentTarget)}
                      >
                        <span className="spot-number" aria-hidden="true">{collection.pins.indexOf(pin) + 1}</span>
                        <span className="spot-label">
                          <strong>{pin.name}</strong>
                          {(pin.address || pin.neighborhood) && (
                            <span className="english">{pin.address || pin.neighborhood}</span>
                          )}
                          <VisitLabel status={pin.visitStatus} />
                        </span>
                        <span aria-hidden="true" className="spot-chevron">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="spots-empty" role="status">
                  <p>{hasQuery ? "이 지도에 일치하는 식당이 없어요." : "이 지도에 담긴 식당이 없어요."}</p>
                  <p className="english" lang="en">{hasQuery ? "No restaurants on this map match your search." : "There are no restaurants on this map yet."}</p>
                </div>
              )}
            </RestaurantSearch>
          </section>
        </div>
      </div>
    </div>
  );
}
