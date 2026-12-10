import { redirect } from "next/navigation";
import { isUuid } from "@/lib/data/ids";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const collectionId = process.env.FORKSTAR_PUBLIC_COLLECTION_ID?.trim();

  if (isUuid(collectionId)) {
    redirect(`/collections/${collectionId.toLowerCase()}`);
  }

  return (
    <div className="collection-page">
      <header className="page-intro">
        <div className="page-intro-title">
          <h1>공개 지도</h1>
          <p className="page-title-en" lang="en">Public map</p>
        </div>
      </header>
      <section className="card view-state" aria-labelledby="map-setup-title">
        <h2 id="map-setup-title">공개 지도를 준비 중이에요</h2>
        <p className="english" lang="en">The public map is being set up.</p>
        <p>공유받은 지도 링크를 열어 주세요.</p>
        <p className="english" lang="en">Open the map link you were sent.</p>
      </section>
    </div>
  );
}
