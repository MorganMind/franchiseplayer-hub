import { Suspense } from "react";
import { FpPageLoader } from "@/components/fp-page-loader";
import { ComparePageClient } from "./compare-page-client";

export const dynamic = "force-static";

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-7 py-4">
          <FpPageLoader variant="generic" caption="Compare" inline />
        </main>
      }
    >
      <ComparePageClient />
    </Suspense>
  );
}