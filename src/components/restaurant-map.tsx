"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicPin } from "@/lib/contracts";
import styles from "./restaurant-map.module.css";

interface Coordinates {
  lat: number;
  lng: number;
}

type MapPosition = Coordinates | { x: number; y: number };

interface NaverMap {
  autoResize(): void;
  destroy(): void;
  fitBounds(positions: Coordinates[], options: { top: number; right: number; bottom: number; left: number; maxZoom: number }): void;
  getCenter(): MapPosition;
  getZoom(): number;
  setCenter(position: Coordinates): void;
  updateBy(position: MapPosition, zoom: number): void;
}

interface NaverMarker {
  setMap(map: NaverMap | null): void;
  setZIndex(index: number): void;
}

interface NaverMaps {
  Map: new (container: HTMLElement, options: {
    zoom: number;
    zoomControl: boolean;
    scrollWheel: boolean;
  }) => NaverMap;
  Marker: new (options: {
    map: NaverMap;
    position: Coordinates;
    clickable?: boolean;
    zIndex?: number;
    icon: {
      content: HTMLElement;
      size: { width: number; height: number };
      anchor: { x: number; y: number };
    };
  }) => NaverMarker;
}

type NaverWindow = Window & {
  naver?: { maps?: Partial<NaverMaps> & { jsContentLoaded?: boolean } };
  forkstarNaverMapReady?: () => void;
  navermap_authFailure?: () => void;
};

type MapSession = { map: NaverMap; sdk: NaverMaps };
type MapMarker = { marker: NaverMarker; button: HTMLButtonElement; position: Coordinates };
type MapPreviewPlace = { name: string; address: string; latitude: number; longitude: number };

const CLIENT_ID = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;
const PIN_SIZE = 44;
const authFailureListeners = new Set<() => void>();
let sdkPromise: Promise<NaverMaps> | undefined;
let sdkAuthFailed = false;

function loadNaverMaps(clientId: string) {
  if (!sdkPromise) {
    sdkPromise = new Promise<NaverMaps>((resolve, reject) => {
      const browser = window as NaverWindow;
      const script = document.createElement("script");
      const url = new URL("https://oapi.map.naver.com/openapi/v3/maps.js");
      url.searchParams.set("ncpKeyId", clientId);
      url.searchParams.set("callback", "forkstarNaverMapReady");
      let settled = false;
      let readinessCheck: number | undefined;

      const stopWaiting = () => {
        settled = true;
        window.clearTimeout(timeout);
        window.clearTimeout(readinessCheck);
        script.onload = null;
        script.onerror = null;
      };
      const failure = () => {
        if (settled) return;
        stopWaiting();
        reject(new Error("NAVER Maps could not be loaded."));
      };
      const timeout = window.setTimeout(failure, 12_000);

      const checkReadiness = () => {
        if (settled) return;

        window.clearTimeout(readinessCheck);
        const sdk = browser.naver?.maps;
        if (sdk?.jsContentLoaded !== false && typeof sdk?.Map === "function" && typeof sdk.Marker === "function") {
          stopWaiting();
          resolve({ Map: sdk.Map, Marker: sdk.Marker });
          return;
        }

        // The SDK can call the URL callback before exposing its constructors.
        readinessCheck = window.setTimeout(checkReadiness, 50);
      };
      browser.forkstarNaverMapReady = checkReadiness;
      browser.navermap_authFailure = () => {
        sdkAuthFailed = true;
        failure();
        authFailureListeners.forEach((notify) => notify());
      };

      script.src = url.href;
      script.async = true;
      script.onload = checkReadiness;
      script.onerror = failure;
      document.head.append(script);
    });
  }

  return sdkPromise;
}

function removeMarkers(markers: Map<string, MapMarker>) {
  for (const { marker } of markers.values()) marker.setMap(null);
  markers.clear();
}

export function RestaurantMap({
  pins,
  selectedPlaceId,
  onSelect,
  bouncedPlaceId,
  previewPlace,
  selectionRevision = 0,
}: {
  pins: PublicPin[];
  selectedPlaceId: string | null;
  onSelect: (placeId: string, trigger?: HTMLButtonElement) => void;
  bouncedPlaceId: string | null;
  previewPlace?: MapPreviewPlace | null;
  selectionRevision?: number;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const markers = useRef(new Map<string, MapMarker>());
  const previewMarker = useRef<NaverMarker | null>(null);
  const previousViewport = useRef<{ center: MapPosition; zoom: number } | null>(null);
  const [session, setSession] = useState<MapSession | null>(null);
  const [failed, setFailed] = useState(false);
  const activePreview = selectedPlaceId === null ? previewPlace : null;

  useEffect(() => {
    const container = canvas.current;
    if (!CLIENT_ID || !container) return;

    const activeMarkers = markers.current;
    let active = true;
    let map: NaverMap | undefined;
    let resizeObserver: ResizeObserver | undefined;

    const showFailure = () => {
      if (active) setFailed(true);
    };

    authFailureListeners.add(showFailure);
    void loadNaverMaps(CLIENT_ID).then((sdk) => {
      if (!active) return;
      if (sdkAuthFailed) {
        showFailure();
        return;
      }

      map = new sdk.Map(container, {
        zoom: 16,
        zoomControl: true,
        scrollWheel: false,
      });

      if (container.parentElement) {
        resizeObserver = new ResizeObserver(() => map?.autoResize());
        resizeObserver.observe(container.parentElement);
      }
      setSession({ map, sdk });
    }).catch(showFailure);

    return () => {
      active = false;
      authFailureListeners.delete(showFailure);
      resizeObserver?.disconnect();
      removeMarkers(activeMarkers);
      previewMarker.current?.setMap(null);
      previewMarker.current = null;
      previousViewport.current = null;
      map?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    const { map, sdk } = session;
    const activeMarkers = markers.current;

    pins.forEach((pin, index) => {
      const position = { lat: pin.latitude, lng: pin.longitude };
      const button = document.createElement("button");
      button.type = "button";
      button.className = `restaurant-map__marker ${styles.marker}`;
      const number = document.createElement("span");
      number.className = styles.markerNumber;
      number.textContent = String(index + 1);
      const name = document.createElement("span");
      name.className = styles.markerName;
      name.textContent = pin.name;
      button.append(number, name);
      button.title = pin.name;
      button.setAttribute("aria-label", `${pin.name} · 지도 핀 ${index + 1} / Map pin ${index + 1}`);
      button.onclick = (event) => {
        event.stopPropagation();
        onSelect(pin.placeId, button);
      };

      const marker = new sdk.Marker({
        map,
        position,
        icon: {
          content: button,
          size: { width: PIN_SIZE, height: PIN_SIZE },
          anchor: { x: PIN_SIZE / 2, y: PIN_SIZE / 2 },
        },
      });
      activeMarkers.set(pin.placeId, { marker, button, position });
    });

    const positions = Array.from(activeMarkers.values(), ({ position }) => position);
    if (positions.length === 1) map.setCenter(positions[0]);
    if (positions.length > 1) {
      map.fitBounds(positions, { top: 54, right: 54, bottom: 54, left: 54, maxZoom: 17 });
    }

    return () => removeMarkers(activeMarkers);
  }, [session, pins, onSelect]);

  useEffect(() => {
    if (!session || !activePreview || failed) return;

    const { map, sdk } = session;
    const position = { lat: activePreview.latitude, lng: activePreview.longitude };
    const icon = document.createElement("span");
    icon.className = styles.previewMarker;
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", `${activePreview.name} · 검색 결과 / Search result`);

    const marker = new sdk.Marker({
      map,
      position,
      clickable: false,
      zIndex: 2,
      icon: { content: icon, size: { width: 34, height: 38 }, anchor: { x: 17, y: 35 } },
    });
    previewMarker.current = marker;

    return () => {
      if (previewMarker.current === marker) {
        marker.setMap(null);
        previewMarker.current = null;
      }
    };
  }, [session, activePreview, failed]);

  useEffect(() => {
    if (!session || failed) return;

    const { map } = session;
    if (activePreview) {
      previousViewport.current ??= { center: map.getCenter(), zoom: map.getZoom() };
      map.updateBy({ lat: activePreview.latitude, lng: activePreview.longitude }, 17);
      return;
    }

    const activeMarker = selectedPlaceId ? markers.current.get(selectedPlaceId) : undefined;
    const viewport = previousViewport.current;
    if (viewport) {
      previousViewport.current = null;
      map.updateBy(activeMarker?.position ?? viewport.center, viewport.zoom);
    } else if (activeMarker) {
      map.setCenter(activeMarker.position);
    }
  }, [session, pins, selectedPlaceId, activePreview, failed, selectionRevision]);

  useEffect(() => {
    for (const [id, { marker, button }] of markers.current) {
      const isSelected = selectedPlaceId === id;
      button.setAttribute("aria-pressed", String(isSelected));
      button.dataset.bounce = String(bouncedPlaceId === id);
      marker.setZIndex(isSelected ? 1 : 0);
    }
  }, [session, pins, selectedPlaceId, bouncedPlaceId]);

  const unavailable = !CLIENT_ID || failed;
  const ready = Boolean(session) && !unavailable;

  return (
    <div className="restaurant-map" role="group" aria-label="식당 지도 / Restaurant map">
      <div ref={canvas} className="restaurant-map__canvas" hidden={unavailable} inert={!ready} aria-hidden={!ready} />
      {!ready && (
        <div className="restaurant-map__state" role="status">
          <span className="restaurant-map__state-icon" aria-hidden="true">⌖</span>
          <strong>{unavailable ? "지도를 불러올 수 없어요" : "지도를 불러오는 중이에요"}</strong>
          <p lang="en">{unavailable ? "Map unavailable" : "Loading map"}</p>
          {unavailable && (
            <p>
              {activePreview ? "검색 결과에서 주소를 확인할 수 있어요." : "식당 목록에서 가고 싶은 곳을 골라보세요."}
              <br />
              <span className="english" lang="en">
                {activePreview ? "See the address in the search result." : "Choose a restaurant from the list."}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
