import { Suspense } from "react";

import { CollectionExplorer, CollectionLoading } from "@/components/collection-explorer";

export default async function CollectionPage({ params }: { params: Promise<{ collectionId: string }> }) {
  const { collectionId } = await params;

  return (
    <Suspense fallback={<CollectionLoading />}>
      <CollectionExplorer key={collectionId} collectionId={collectionId} />
    </Suspense>
  );
}
