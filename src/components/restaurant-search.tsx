"use client";

import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";

import type { PublicPin } from "@/lib/contracts";
import styles from "./restaurant-search.module.css";

/** GET /api/search/places?q=… returns { results: ExternalSearchPlace[] }. Coordinates are WGS84 decimal degrees. */
export type ExternalSearchPlace = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  sourceUrl?: string | null;
};

type ExternalLookup =
  | { status: "idle" | "loading" | "unavailable" }
  | { status: "ready"; results: ExternalSearchPlace[] };

function normalizeSearch(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("ko-KR").trim();
}

export function filterPublicPins(pins: PublicPin[], query: string) {
  const normalizedQuery = normalizeSearch(query);
  if (!normalizedQuery) return { pins, hasQuery: false };

  const terms = normalizedQuery.split(/\s+/u);
  return {
    pins: pins.filter((pin) => {
      const text = normalizeSearch([pin.name, pin.neighborhood, pin.address].join(" "));
      return terms.every((term) => text.includes(term));
    }),
    hasQuery: true,
  };
}

function isPreviewedPlace(place: ExternalSearchPlace, preview: ExternalSearchPlace | null) {
  return preview !== null &&
    place.name === preview.name && place.address === preview.address &&
    place.latitude === preview.latitude && place.longitude === preview.longitude;
}

function isExternalSearchPlace(value: unknown): value is ExternalSearchPlace {
  if (!value || typeof value !== "object") return false;
  const place = value as Partial<ExternalSearchPlace>;
  return typeof place.name === "string" && Boolean(place.name.trim()) &&
    typeof place.address === "string" && Boolean(place.address.trim()) &&
    typeof place.latitude === "number" && Math.abs(place.latitude) <= 90 &&
    typeof place.longitude === "number" && Math.abs(place.longitude) <= 180;
}

function safeSourceUrl(value: ExternalSearchPlace["sourceUrl"]) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function RestaurantSearch({
  query,
  hasQuery,
  inputRef,
  onQueryChange,
  previewPlace,
  onPreview,
  onDismissPreview,
  children,
}: {
  query: string;
  hasQuery: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  previewPlace: ExternalSearchPlace | null;
  onPreview: (place: ExternalSearchPlace) => void;
  onDismissPreview: () => void;
  children: ReactNode;
}) {
  const inputId = useId();
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const previewSource = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [lookup, setLookup] = useState<ExternalLookup>({ status: "idle" });

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (previewPlace) previewHeading.current?.focus();
  }, [previewPlace]);

  function changeQuery(value: string) {
    request.current?.abort();
    onQueryChange(value);
    setLookup({ status: "idle" });
  }

  async function searchExternal() {
    const keyword = query.trim();
    if (!keyword) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLookup({ status: "loading" });

    try {
      const params = new URLSearchParams({ q: keyword });
      const response = await fetch(`/api/search/places?${params}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("External search is unavailable");
      const data: { results?: unknown } | null = await response.json();
      if (!data || !Array.isArray(data.results) || !data.results.every(isExternalSearchPlace)) {
        throw new Error("Invalid external search response");
      }
      if (!controller.signal.aborted) setLookup({ status: "ready", results: data.results });
    } catch {
      if (!controller.signal.aborted) setLookup({ status: "unavailable" });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function dismissPreview() {
    onDismissPreview();
    if (previewSource.current?.isConnected) previewSource.current.focus();
    else inputRef.current?.focus();
  }

  return (
    <>
      <div className={styles.search} role="search" aria-label="이 지도의 식당 찾기 / Find restaurants on this map">
        <label className="sr-only" htmlFor={inputId}>
          이 지도에서 식당 이름으로 찾기 <span lang="en">Find a restaurant by name on this map</span>
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className={styles.input}
          type="search"
          value={query}
          placeholder="식당 이름 검색"
          onChange={(event) => changeQuery(event.currentTarget.value)}
        />
      </div>

      {children}

      {hasQuery && (
        <div className={styles.search}>
          <button
            className={styles.externalSearch}
            type="button"
            disabled={lookup.status === "loading"}
            onClick={() => void searchExternal()}
          >
            네이버에서도 찾아보기 <span lang="en">Search NAVER</span>
          </button>

          {lookup.status === "loading" && (
            <p className={styles.resultMessage} role="status">
              네이버에서 찾는 중이에요.
              <span className="english" lang="en">Searching NAVER…</span>
            </p>
          )}
          {lookup.status === "unavailable" && (
            <p className={styles.resultMessage} role="status">
              네이버에서 찾지 못했어요. 다시 눌러보세요.
              <span className="english" lang="en">NAVER search failed. Try again.</span>
            </p>
          )}
          {lookup.status === "ready" && (lookup.results.length ? (
            <section className={styles.results} aria-label="네이버 검색 결과 / NAVER search results">
              <h3>네이버 검색 결과 <span className="english" lang="en">NAVER results</span></h3>
              <ul>
                {lookup.results.map((place, index) => {
                  const sourceUrl = safeSourceUrl(place.sourceUrl);
                  return (
                    <li className={styles.externalResult} key={`${index}-${place.name}-${place.address}`}>
                      <button
                        className={styles.resultButton}
                        type="button"
                        aria-pressed={isPreviewedPlace(place, previewPlace)}
                        onClick={(event) => {
                          previewSource.current = event.currentTarget;
                          onPreview(place);
                        }}
                      >
                        <strong>{place.name}</strong>
                        <span>{place.address}</span>
                      </button>
                      {sourceUrl && (
                        <a className={styles.sourceLink} href={sourceUrl} target="_blank" rel="noreferrer" aria-label={`${place.name} · 원본 보기 / View source`}>
                          원본 보기 <span lang="en">View source</span>
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <p className={styles.resultMessage} role="status">
              네이버에 일치하는 결과가 없어요.
              <span className="english" lang="en">No matching results on NAVER.</span>
            </p>
          ))}
        </div>
      )}

      {previewPlace && (
        <section className={styles.preview} aria-labelledby={`${inputId}-preview`}>
          <p className={styles.previewType}>네이버 위치 미리보기 <span lang="en">NAVER map preview</span></p>
          <h3 id={`${inputId}-preview`} ref={previewHeading} tabIndex={-1}>{previewPlace.name}</h3>
          <p className={styles.previewAddress}>{previewPlace.address}</p>
          <div className={styles.previewHelp}>
            <p>저장하려면 이 지도의 식당 목록에서 골라 주세요.</p>
            <p className="english" lang="en">To save a restaurant, choose one from this map’s list.</p>
          </div>
          <button className="button button-secondary" type="button" onClick={dismissPreview}>
            미리보기 닫기 <span lang="en">Close preview</span>
          </button>
        </section>
      )}
    </>
  );
}
