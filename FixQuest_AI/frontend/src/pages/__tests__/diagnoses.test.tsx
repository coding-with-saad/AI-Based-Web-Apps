import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type { Appliance, Diagnosis } from "../../lib/api/types";
import {
  applianceFixture,
  diagnosisFixture,
  errorResponse,
  jsonResponse,
  memberUser,
  pageOf,
  renderApp,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
});

interface DiagnosisApiOptions {
  appliances?: Appliance[];
  appliancesError?: boolean;
  applianceFailures?: number;
  history?: Diagnosis[];
  detail?: Diagnosis;
  detailStatus?: number;
  create?: (body: Record<string, unknown>) => Response | Promise<Response>;
  feedback?: (body: Record<string, unknown>) => Response;
}

function stubDiagnosisApi(options: DiagnosisApiOptions = {}) {
  let applianceFailures =
    options.applianceFailures ?? (options.appliancesError ? Number.POSITIVE_INFINITY : 0);
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const path = url.pathname;

      if (path.endsWith("/v1/auth/me")) {
        return jsonResponse(memberUser);
      }

      if (path.endsWith("/v1/appliances") && method === "GET") {
        if (applianceFailures > 0) {
          applianceFailures -= 1;
          return errorResponse("Server error.", 500, "INTERNAL_ERROR");
        }
        return jsonResponse(
          pageOf(options.appliances ?? [], {
            page_size: Number(url.searchParams.get("page_size") ?? "100"),
          }),
        );
      }

      if (path.endsWith("/v1/diagnoses") && method === "GET") {
        const urgency = url.searchParams.get("urgency");
        const items = (options.history ?? []).filter(
          (item) => !urgency || item.urgency === urgency,
        );
        return jsonResponse(
          pageOf(items, {
            page_size: Number(url.searchParams.get("page_size") ?? "10"),
            total: options.history?.length ?? items.length,
          }),
        );
      }

      if (path.endsWith("/v1/diagnoses") && method === "POST") {
        if (options.create) {
          return options.create(JSON.parse(String(init?.body)) as Record<string, unknown>);
        }
        return jsonResponse(diagnosisFixture(), 201);
      }

      const feedbackMatch = /\/v1\/diagnoses\/([^/]+)\/feedback$/.exec(path);
      if (feedbackMatch && method === "POST") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        if (options.feedback) {
          return options.feedback(body);
        }
        return jsonResponse(
          {
            id: "feedback-1",
            diagnosis_id: feedbackMatch[1],
            helpful: body.helpful,
            corrected_category: body.corrected_category ?? null,
            note: body.note ?? null,
            created_at: "2026-02-02T00:00:00Z",
          },
          201,
        );
      }

      const detailMatch = /\/v1\/diagnoses\/([^/]+)$/.exec(path);
      if (detailMatch && method === "GET") {
        if (options.detailStatus && options.detailStatus !== 200) {
          return errorResponse("Diagnosis not found.", options.detailStatus, "NOT_FOUND");
        }
        return jsonResponse(options.detail ?? diagnosisFixture());
      }

      return errorResponse("Not found.", 404, "NOT_FOUND");
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

async function chooseApplianceAndContinue(user: ReturnType<typeof userEvent.setup>) {
  const select = await screen.findByLabelText(/which appliance/i);
  await user.selectOptions(select, "appliance-1");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Describe the symptoms" });
}

describe("diagnosis history", () => {
  it("lists saved diagnoses with urgency and safety context", async () => {
    stubDiagnosisApi({
      history: [
        diagnosisFixture({
          id: "diagnosis-history-1",
          safety_flags: ["burning_smell"],
          urgency: "high",
          ai_response: {
            ...diagnosisFixture().ai_response,
            urgency: "high",
          },
        }),
      ],
    });
    renderApp("/app/diagnoses");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Diagnosis history" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("The unit blows warm air and makes a rattling sound."),
    ).toBeInTheDocument();
    expect(screen.getByText("1 diagnosis")).toBeInTheDocument();
    expect(screen.getByText("High urgency")).toBeInTheDocument();
    expect(screen.getByText("Safety warning")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /living room ac/i }),
    ).toHaveAttribute("href", "/app/diagnoses/diagnosis-history-1");
  });

  it("filters history by appliance", async () => {
    const fetchMock = stubDiagnosisApi({
      appliances: [applianceFixture()],
      history: [diagnosisFixture()],
    });
    const user = userEvent.setup();
    renderApp("/app/diagnoses");

    const filter = await screen.findByLabelText(/filter by appliance/i);
    await screen.findByRole("option", { name: "Living Room AC" });
    await user.selectOptions(filter, "appliance-1");

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input]) => {
          const url = new URL(String(input));
          return (
            url.pathname.endsWith("/v1/diagnoses") &&
            url.searchParams.get("appliance_id") === "appliance-1"
          );
        }),
      ).toBe(true);
    });
  });

  it("shows an empty state and supports the urgency filter", async () => {
    stubDiagnosisApi({ history: [] });
    const user = userEvent.setup();
    renderApp("/app/diagnoses");

    expect(await screen.findByText("No diagnoses yet")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/filter by urgency/i), "emergency");
    expect(await screen.findByText("No diagnoses match these filters")).toBeInTheDocument();
  });
});

describe("new diagnosis", () => {
  it("shows an appliance-loading error and recovers when the user retries", async () => {
    const fetchMock = stubDiagnosisApi({
      appliances: [applianceFixture()],
      applianceFailures: 1,
    });
    const user = userEvent.setup();
    renderApp("/app/diagnoses/new");

    expect(await screen.findByText("Appliances unavailable")).toBeInTheDocument();
    expect(screen.queryByLabelText(/which appliance/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText(/which appliance/i)).toBeInTheDocument();
    const applianceRequests = fetchMock.mock.calls.filter(
      ([input, init]) =>
        String(input).includes("/v1/appliances") &&
        (init?.method ?? "GET") === "GET",
    );
    expect(applianceRequests).toHaveLength(2);
  });

  it("guides through appliance and symptoms, shows analyzing state, and saves", async () => {
    let resolveCreate: (response: Response) => void = () => undefined;
    const created = diagnosisFixture({
      id: "diagnosis-new",
      input_summary: "It runs but does not cool the room.",
      symptoms: "It runs but does not cool the room.",
      ai_response: {
        ...diagnosisFixture().ai_response,
        summary: "A restricted airflow issue is one possibility.",
      },
    });

    const fetchMock = stubDiagnosisApi({
      appliances: [applianceFixture()],
      detail: created,
      create: () =>
        new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        }),
    });
    const user = userEvent.setup();
    renderApp("/app/diagnoses/new");

    await chooseApplianceAndContinue(user);
    await user.click(
      screen.getByRole("button", { name: "It runs but does not cool the room." }),
    );
    expect(screen.getByLabelText(/what are you noticing/i)).toHaveValue(
      "It runs but does not cool the room.",
    );

    await user.click(screen.getByRole("button", { name: "Analyze symptoms" }));
    expect(await screen.findByText("Analyzing your description…")).toBeInTheDocument();

    resolveCreate(jsonResponse(created, 201));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Diagnosis result" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("A restricted airflow issue is one possibility."),
    ).toBeInTheDocument();

    const post = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith("/v1/diagnoses") && init?.method === "POST",
    );
    expect(post).toBeDefined();
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      appliance_id: "appliance-1",
      symptoms: "It runs but does not cool the room.",
    });
  });

  it("shows an honest provider error and never fabricates a result", async () => {
    stubDiagnosisApi({
      appliances: [applianceFixture()],
      create: () =>
        errorResponse(
          "AI diagnosis is temporarily unavailable.",
          503,
          "AI_UNAVAILABLE",
        ),
    });
    const user = userEvent.setup();
    renderApp("/app/diagnoses/new");

    await chooseApplianceAndContinue(user);
    await user.type(
      screen.getByLabelText(/what are you noticing/i),
      "The fridge is warm but the freezer still works.",
    );
    await user.click(screen.getByRole("button", { name: "Analyze symptoms" }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("AI guidance is unavailable")).toBeInTheDocument();
    expect(within(alert).getByText(/No diagnosis was created/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what are you noticing/i)).toHaveValue(
      "The fridge is warm but the freezer still works.",
    );
    expect(
      screen.queryByRole("heading", { level: 1, name: "Diagnosis result" }),
    ).not.toBeInTheDocument();
  });

  it("requires an appliance context and a symptom description", async () => {
    const fetchMock = stubDiagnosisApi({ appliances: [applianceFixture()] });
    const user = userEvent.setup();
    renderApp("/app/diagnoses/new");

    await screen.findByLabelText(/which appliance/i);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("Choose an appliance, or switch to describing it without one."),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/which appliance/i), "appliance-1");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Describe the symptoms" });
    await user.click(screen.getByRole("button", { name: "Analyze symptoms" }));

    expect(
      await screen.findByText("Describe what you are noticing before analyzing."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });
});

describe("diagnosis result", () => {
  it("prominently shows emergency safety warnings and possibility language", async () => {
    const emergency = diagnosisFixture({
      id: "diagnosis-emergency",
      urgency: "emergency",
      safety_flags: ["smoke"],
      safety_screened: true,
      ai_response: {
        summary: "Potential safety hazard detected.",
        possible_causes: [
          {
            title: "Potential safety hazard",
            explanation: "The described symptoms require safety-first handling.",
            likelihood_label: "high",
          },
        ],
        safe_checks: ["Keep people and pets away from the appliance."],
        urgency: "emergency",
        safety_warnings: [
          "Smoke is a fire hazard. Leave the area and call emergency services.",
        ],
        recommended_next_steps: [
          "Contact emergency services and a qualified technician.",
        ],
        professional_help_recommended: true,
        disclaimer: "This is automated safety guidance, not a confirmed diagnosis.",
      },
    });
    stubDiagnosisApi({ detail: emergency });
    renderApp("/app/diagnoses/diagnosis-emergency");

    await screen.findByRole("heading", { level: 1, name: "Diagnosis result" });
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Emergency safety warning")).toBeInTheDocument();
    expect(
      within(alert).getByText(
        "Smoke is a fire hazard. Leave the area and call emergency services.",
      ),
    ).toBeInTheDocument();
    expect(within(alert).getByText(/Safety screening detected: smoke/i)).toBeInTheDocument();

    expect(screen.getByText("Possible causes")).toBeInTheDocument();
    expect(
      screen.getByText(/possibilities to discuss with a qualified technician, not confirmed facts/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This is automated safety guidance, not a confirmed diagnosis."),
    ).toBeInTheDocument();
  });

  it("renders validated sections and asks for useful feedback follow-ups", async () => {
    const detail = diagnosisFixture({
      id: "diagnosis-feedback",
      ai_response: {
        summary: "A dirty filter is one possible cause.",
        possible_causes: [
          {
            title: "Dirty filter",
            explanation: "Restricted airflow can reduce cooling.",
            likelihood_label: "medium",
          },
        ],
        safe_checks: ["Check the filter with the appliance switched off."],
        urgency: "low",
        safety_warnings: [],
        recommended_next_steps: ["Contact a qualified technician if it continues."],
        professional_help_recommended: false,
        disclaimer: "Advisory only; not a confirmed diagnosis.",
      },
    });
    const fetchMock = stubDiagnosisApi({ detail });
    const user = userEvent.setup();
    renderApp("/app/diagnoses/diagnosis-feedback");

    await screen.findByText("A dirty filter is one possible cause.");
    expect(screen.getByText("Safe checks")).toBeInTheDocument();
    expect(screen.getByText("Recommended next steps")).toBeInTheDocument();
    expect(screen.getByText("Advisory only; not a confirmed diagnosis.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/correct category/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "No, not quite" }));
    await user.selectOptions(screen.getByLabelText(/correct category/i), "refrigerator");
    await user.type(
      screen.getByLabelText(/what could be better/i),
      "Please mention checking the door seal.",
    );
    await user.click(screen.getByRole("button", { name: "Send feedback" }));

    expect(await screen.findByText("Feedback recorded")).toBeInTheDocument();
    const feedbackCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith("/v1/diagnoses/diagnosis-feedback/feedback"),
    );
    expect(feedbackCall).toBeDefined();
    expect(JSON.parse(String(feedbackCall?.[1]?.body))).toEqual({
      helpful: false,
      corrected_category: "refrigerator",
      note: "Please mention checking the door seal.",
    });
  });

  it("shows a retryable error when a diagnosis cannot be loaded", async () => {
    stubDiagnosisApi({ detailStatus: 500 });
    renderApp("/app/diagnoses/diagnosis-missing");

    expect(await screen.findByText("Could not load diagnosis")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
