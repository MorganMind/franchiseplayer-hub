"use client";

import { useEffect, useState } from "react";
import { getMockDraft, getNflTeams } from "@/lib/api-client";
import type { SavedMockDraft } from "@/lib/api";
import { MockDraftRecapShare } from "./mock-draft-recap-share";
import styles from "./mock-draft-recap-page.module.css";

function draftIdFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const pathMatch = window.location.pathname.match(/\/mock\/([^/]+)\/?$/);
  if (pathMatch?.[1] && pathMatch[1] !== "recap") {
    return decodeURIComponent(pathMatch[1]);
  }
  return new URLSearchParams(window.location.search).get("draft");
}

export function MockDraftRecapPageClient() {
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SavedMockDraft | null>(null);
  const [teamName, setTeamName] = useState("Your team");
  const [gradeLabel, setGradeLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftId(draftIdFromLocation());
  }, []);

  useEffect(() => {
    if (!draftId) return;
    let cancelled = false;
    (async () => {
      const data = await getMockDraft(draftId);
      if (cancelled) return;
      if (!data) {
        setError("This mock draft could not be found.");
        return;
      }
      setDraft(data);
      setGradeLabel(
        data.grade != null && Number.isFinite(data.grade)
          ? data.grade.toFixed(1)
          : null,
      );
      const teams = await getNflTeams();
      if (cancelled) return;
      const team = teams?.find(
        (t) => t.abbr.toUpperCase() === (data.teamAbbr ?? "").toUpperCase(),
      );
      setTeamName(team?.name ?? data.teamAbbr ?? "Your team");
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId]);

  if (!draftId) {
    return (
      <p className={styles.sub} style={{ padding: 24 }}>
        Loading recap…
      </p>
    );
  }

  if (error) {
    return (
      <p className={styles.sub} style={{ padding: 24 }}>
        {error}
      </p>
    );
  }

  if (!draft) {
    return (
      <p className={styles.sub} style={{ padding: 24 }}>
        Loading recap…
      </p>
    );
  }

  return (
    <MockDraftRecapShare
      draft={draft}
      teamName={teamName}
      gradeLabel={gradeLabel}
    />
  );
}