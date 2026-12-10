import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import type { CreateCollectionPlaceRequest, CreateCollectionPlaceResponse } from "@/lib/contracts";
import { isUuid } from "@/lib/data/ids";
import styles from "./collection-place-editor.module.css";

type PlaceDetails = Omit<CreateCollectionPlaceRequest, "confirmed">;
type EditorStep =
  | { kind: "edit"; place?: PlaceDetails }
  | { kind: "review"; place: PlaceDetails };

const errors = {
  invalid: ["이름, 주소와 좌표를 확인해 주세요.", "Check the name, address and coordinates."],
  signedOut: ["다시 로그인한 뒤 추가해 주세요.", "Sign in again to add this restaurant."],
  forbidden: ["이 공개 지도의 소유자만 식당을 추가할 수 있어요.", "Only the map owner can add restaurants."],
  unavailable: ["이 공개 지도에 식당을 추가할 수 없어요.", "This public map is unavailable."],
  request: ["저장 결과를 확인하지 못했어요. 다시 시도해 주세요.", "Couldn’t confirm the save. Try again."],
} as const;

function readPlace(form: HTMLFormElement): PlaceDetails | null {
  const fields = new FormData(form);
  const name = String(fields.get("name") ?? "").trim();
  const address = String(fields.get("address") ?? "").trim();
  const neighborhood = String(fields.get("neighborhood") ?? "").trim();
  const latitude = Number(fields.get("latitude") || NaN);
  const longitude = Number(fields.get("longitude") || NaN);

  if (
    !name || name.length > 100 || !address || address.length > 300 || neighborhood.length > 100 ||
    !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)
  ) {
    return null;
  }

  return { name, address, neighborhood: neighborhood || null, latitude, longitude };
}

export function CollectionPlaceEditor({
  collectionId,
  onPublished,
}: {
  collectionId: string;
  onPublished: (placeId: string) => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [step, setStep] = useState<EditorStep | null>(null);
  const [error, setError] = useState<keyof typeof errors | null>(null);
  const [saving, setSaving] = useState(false);
  const stage = step?.kind;

  useEffect(() => {
    if (stage) heading.current?.focus();
  }, [stage]);

  function close() {
    setStep(null);
    setError(null);
    trigger.current?.focus();
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const place = readPlace(event.currentTarget);
    if (!place) {
      setError("invalid");
      return;
    }

    setError(null);
    setStep({ kind: "review", place });
  }

  async function publish(place: PlaceDetails) {
    if (pending.current) return;

    pending.current = true;
    setSaving(true);
    setError(null);

    try {
      const body: CreateCollectionPlaceRequest = { ...place, confirmed: true };
      const response = await fetch(`/api/collections/${encodeURIComponent(collectionId)}/places`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        switch (response.status) {
          case 400:
            setError("invalid");
            break;
          case 401:
            setError("signedOut");
            break;
          case 403:
            setError("forbidden");
            break;
          case 404:
            setError("unavailable");
            break;
          default:
            setError("request");
        }
        return;
      }

      const result = await response.json() as CreateCollectionPlaceResponse | null;
      if (!isUuid(result?.placeId)) throw new Error("Invalid place response");
      setStep(null);
      onPublished(result.placeId);
    } catch {
      setError("request");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <div className={styles.owner}>
      <button
        ref={trigger}
        className="button button-secondary"
        type="button"
        aria-expanded={step !== null}
        disabled={saving}
        onClick={() => step ? close() : setStep({ kind: "edit" })}
      >
        공개 지도에 식당 추가 <span lang="en">Add a restaurant</span>
      </button>

      {step && (
        <section className={styles.editor} aria-labelledby={headingId}>
          {step.kind === "edit" ? (
            <>
              <h3 id={headingId} ref={heading} tabIndex={-1}>확인한 식당 정보 입력</h3>
              <p className="english" lang="en">Enter the restaurant details you verified.</p>
              <form className={styles.form} onSubmit={review}>
                <label>
                  식당 이름 <span lang="en">Name</span>
                  <input name="name" maxLength={100} defaultValue={step.place?.name} required />
                </label>
                <label>
                  주소 <span lang="en">Address</span>
                  <input name="address" maxLength={300} defaultValue={step.place?.address} required />
                </label>
                <label>
                  동네 (선택) <span lang="en">Neighborhood (optional)</span>
                  <input name="neighborhood" maxLength={100} defaultValue={step.place?.neighborhood ?? ""} />
                </label>
                <div className={styles.coordinates}>
                  <label>
                    위도 <span lang="en">Latitude</span>
                    <input name="latitude" type="number" step="any" min={-90} max={90} defaultValue={step.place?.latitude} required />
                  </label>
                  <label>
                    경도 <span lang="en">Longitude</span>
                    <input name="longitude" type="number" step="any" min={-180} max={180} defaultValue={step.place?.longitude} required />
                  </label>
                </div>
                <div className={styles.actions}>
                  <button className="button button-secondary" type="button" onClick={close}>취소 <span lang="en">Cancel</span></button>
                  <button className="button button-fork" type="submit">입력 내용 확인 <span lang="en">Review details</span></button>
                </div>
              </form>
            </>
          ) : (
            <>
              <h3 id={headingId} ref={heading} tabIndex={-1}>공개 지도에 이 식당을 추가할까요?</h3>
              <p className="english" lang="en">Add this restaurant to the public map?</p>
              <dl className={styles.preview}>
                <dt>식당 이름 <span lang="en">Name</span></dt>
                <dd>{step.place.name}</dd>
                <dt>주소 <span lang="en">Address</span></dt>
                <dd>{step.place.address}</dd>
                {step.place.neighborhood && (
                  <>
                    <dt>동네 <span lang="en">Neighborhood</span></dt>
                    <dd>{step.place.neighborhood}</dd>
                  </>
                )}
                <dt>위도 <span lang="en">Latitude</span></dt>
                <dd>{step.place.latitude}</dd>
                <dt>경도 <span lang="en">Longitude</span></dt>
                <dd>{step.place.longitude}</dd>
              </dl>
              <div className={styles.actions}>
                <button className="button button-secondary" type="button" disabled={saving} onClick={() => {
                  setError(null);
                  setStep({ kind: "edit", place: step.place });
                }}>
                  정보 수정 <span lang="en">Edit details</span>
                </button>
                <button className="button button-fork" type="button" disabled={saving} onClick={() => void publish(step.place)}>
                  {saving ? "추가 중…" : "확인하고 추가"}
                  <span lang="en">{saving ? "Adding…" : "Confirm and add"}</span>
                </button>
              </div>
            </>
          )}
          {error && (
            <p className={`fork-error ${styles.error}`} role="alert">
              {errors[error][0]}
              <span className="english" lang="en">{errors[error][1]}</span>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
