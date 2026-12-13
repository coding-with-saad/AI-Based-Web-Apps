import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarCheck2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  WashingMachine,
  Wrench,
} from "lucide-react";

import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";
import { buttonClasses } from "../components/ui/Button";

const features = [
  {
    icon: WashingMachine,
    title: "Know what you own",
    description:
      "Keep appliance details, purchase dates, and service notes in one calm inventory.",
  },
  {
    icon: Stethoscope,
    title: "Describe symptoms safely",
    description:
      "Receive structured, advisory troubleshooting guidance with deterministic safety screening.",
  },
  {
    icon: CalendarCheck2,
    title: "Plan routine care",
    description:
      "Track maintenance due dates and see upcoming or overdue work at a glance.",
  },
  {
    icon: ShieldCheck,
    title: "Keep coverage clear",
    description:
      "Record warranty dates, provider details, and document metadata without false claims.",
  },
];

export function LandingPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
      <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <Badge variant="brand">
            <Sparkles aria-hidden="true" className="size-3.5" />
            AI-assisted guidance, organized
          </Badge>
          <div className="space-y-4">
            <h1 className="max-w-2xl text-4xl font-semibold leading-[1.1] tracking-tight text-ink sm:text-5xl">
              A calmer way to care for the appliances in your home.
            </h1>
            <p className="max-w-xl text-base leading-7 text-ink-soft sm:text-lg">
              FixQuest AI brings your appliance records, maintenance plans, warranty
              dates, and advisory troubleshooting into one clear workspace.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className={buttonClasses({ size: "lg" })}>
              Create your account
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link
              to="/login"
              className={buttonClasses({ variant: "secondary", size: "lg" })}
            >
              Sign in to your workspace
            </Link>
          </div>
          <p className="max-w-lg text-xs leading-5 text-muted">
            Your workspace is private to your account and holds only the records you
            add. No sample appliances, reviews, or service history are invented.
          </p>
        </div>

        <Card className="overflow-hidden">
          <div className="border-b border-line bg-brand-soft/60 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-brand-ink">Home overview</p>
                <p className="text-xs text-brand-ink/70">Design preview</p>
              </div>
              <Badge variant="success">Calm by default</Badge>
            </div>
          </div>
          <div className="space-y-4 p-5 sm:p-6">
            <div className="rounded-card border border-line bg-canvas p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Today
              </p>
              <p className="mt-2 text-sm leading-6 text-ink-soft">
                Your maintenance and warranty indicators will appear here once data is
                connected.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {features.slice(0, 4).map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="rounded-control border border-line bg-surface p-3"
                  >
                    <Icon aria-hidden="true" className="size-4 text-brand" />
                    <p className="mt-2 text-xs font-semibold text-ink">
                      {feature.title}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      </section>

      <section className="mt-16 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">
            What it holds together
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Practical records, thoughtful guidance, no false certainty.
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title}>
                <CardHeader>
                  <span className="grid size-10 place-items-center rounded-control bg-brand-soft text-brand">
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <CardTitle className="pt-2">{feature.title}</CardTitle>
                  <CardDescription>{feature.description}</CardDescription>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="mt-12 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <Alert variant="warning" title="Safety comes first">
          FixQuest AI offers informational guidance only. It is not a confirmed
          diagnosis or a substitute for a qualified technician. For smoke, sparks,
          burning smells, gas, shock, or severe overheating, keep a safe distance and
          contact appropriate emergency or professional help.
        </Alert>
        <Card>
          <CardContent className="flex h-full flex-col justify-center gap-3 p-5 sm:p-6">
            <Wrench aria-hidden="true" className="size-5 text-brand" />
            <p className="text-sm font-semibold text-ink">
              An informational technician directory
            </p>
            <p className="text-sm leading-6 text-muted">
              Browse directory entries without booking, pricing, availability, or
              invented certifications. Demo entries are always labeled fictional.
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
