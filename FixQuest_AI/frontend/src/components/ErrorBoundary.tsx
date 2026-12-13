import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { TriangleAlert } from "lucide-react";

import { buttonClasses } from "./ui/Button";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics local; never include secrets or tokens in user-facing text.
    console.error("Unhandled UI error", error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="grid min-h-screen place-items-center px-4 py-16">
          <div className="w-full max-w-md space-y-5 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-card bg-danger-soft text-danger">
              <TriangleAlert aria-hidden="true" className="size-7" />
            </span>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Something went wrong
              </h1>
              <p className="text-sm leading-6 text-muted">
                The interface hit an unexpected problem. Reloading usually helps; your
                account data has not been changed by this screen.
              </p>
            </div>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={buttonClasses()}
              >
                Reload page
              </button>
              <a href="/" className={buttonClasses({ variant: "secondary" })}>
                Return home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
