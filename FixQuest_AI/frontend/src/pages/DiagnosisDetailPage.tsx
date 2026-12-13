import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CalendarClock, Plus, Stethoscope } from "lucide-react";

import { DiagnosisFeedbackForm } from "../components/diagnoses/DiagnosisFeedbackForm";
import { DiagnosisResult } from "../components/diagnoses/DiagnosisResult";
import { UrgencyBadge } from "../components/diagnoses/diagnosisMeta";
import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Button, buttonClasses } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { SkeletonCard } from "../components/ui/Skeleton";
import { ApiError } from "../lib/api/client";
import { diagnosesApi } from "../lib/api/endpoints";
import type { Diagnosis } from "../lib/api/types";
import { formatDateTime } from "../lib/utils/date";

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function DiagnosisDetailPage() {
  const { id = "" } = useParams();
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setNotFound(false);

    diagnosesApi
      .get(id)
      .then((record) => {
        if (current) {
          setDiagnosis(record);
        }
      })
      .catch((cause: unknown) => {
        if (!current) {
          return;
        }
        setDiagnosis(null);
        if (cause instanceof ApiError && cause.status === 404) {
          setNotFound(true);
        } else {
          setError(
            messageOf(
              cause,
              "Unable to load this diagnosis. Check your connection and try again.",
            ),
          );
        }
      })
      .finally(() => {
        if (current) {
          setLoading(false);
        }
      });

    return () => {
      current = false;
    };
  }, [id, reloadKey]);

  const refresh = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  return (
    <div className="space-y-6">
      <Link
        to="/app/diagnoses"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-brand"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to diagnosis history
      </Link>

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : notFound ? (
        <Alert variant="warning" title="Diagnosis not found">
          <div className="flex flex-wrap items-center gap-3">
            <span>This diagnosis does not exist or is not part of your history.</span>
            <Link
              to="/app/diagnoses"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              View diagnosis history
            </Link>
          </div>
        </Alert>
      ) : error ? (
        <Alert variant="danger" title="Could not load diagnosis">
          <div className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : diagnosis ? (
        <>
          <PageHeader
            eyebrow={diagnosis.appliance_snapshot?.name?.trim() || "General inquiry"}
            title="Diagnosis result"
            description="Advisory, safety-screened guidance saved from the description you provided."
            actions={
              <Link to="/app/diagnoses/new" className={buttonClasses()}>
                <Plus aria-hidden="true" className="size-4" />
                New diagnosis
              </Link>
            }
          />

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <UrgencyBadge urgency={diagnosis.urgency} />
            <span className="inline-flex items-center gap-1">
              <CalendarClock aria-hidden="true" className="size-3.5" />
              Saved {formatDateTime(diagnosis.created_at)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {diagnosis.ai_generated
                ? "AI-assisted and safety-screened"
                : "Deterministic safety-only guidance"}
            </span>
          </div>

          <DiagnosisResult diagnosis={diagnosis} />

          <Card>
            <CardHeader className="flex flex-row items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-control bg-surface-muted text-ink-soft">
                <Stethoscope aria-hidden="true" className="size-4" />
              </span>
              <div className="space-y-1">
                <CardTitle>What you described</CardTitle>
                <p className="text-sm leading-6 text-muted">
                  Saved exactly as submitted with this diagnosis record.
                </p>
              </div>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-7 text-ink-soft">
                {diagnosis.symptoms}
              </p>
            </CardContent>
          </Card>

          <DiagnosisFeedbackForm diagnosisId={diagnosis.id} />
        </>
      ) : null}
    </div>
  );
}
