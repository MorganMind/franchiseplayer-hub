import type { Metadata } from "next";
import { MockDraftRecapPageClient } from "./mock-draft-recap-page-client";

export const metadata: Metadata = {
  title: "Mock draft recap",
  description: "Share your mock draft class on Franchise Player.",
  openGraph: {
    type: "website",
    title: "Mock draft recap | Franchise Player",
    description: "Share your mock draft class on Franchise Player.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Mock draft recap | Franchise Player",
  },
};

export default function MockDraftRecapPage() {
  return <MockDraftRecapPageClient />;
}