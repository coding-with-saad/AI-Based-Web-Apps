import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStore } from "../../lib/api/client";
import type {
  Conversation,
  ConversationDetail,
  ConversationExchange,
  ConversationMessage,
  Diagnosis,
} from "../../lib/api/types";
import {
  diagnosisFixture,
  errorResponse,
  jsonResponse,
  memberUser,
  renderApp,
} from "../../test/render";

afterEach(() => {
  vi.unstubAllGlobals();
  tokenStore.clear();
});

const conversation: Conversation = {
  id: "conv-1",
  title: "AC not cooling",
  category: "air_conditioner",
  message_count: 2,
  created_at: "2026-02-01T10:00:00Z",
  updated_at: "2026-02-01T10:05:00Z",
};

function message(overrides: Partial<ConversationMessage> = {}): ConversationMessage {
  return {
    id: "message-1",
    role: "user",
    content: "The AC runs but the room stays warm.",
    diagnosis_id: null,
    ai_response: null,
    urgency: null,
    safety_flags: [],
    ai_generated: null,
    created_at: "2026-02-01T10:00:00Z",
    ...overrides,
  };
}

const assistant = message({
  id: "message-2",
  role: "assistant",
  content: "Restricted airflow is a likely contributor.",
  diagnosis_id: "diagnosis-1",
  urgency: "low",
  ai_generated: true,
  ai_response: {
    summary: "Restricted airflow is a likely contributor.",
    possible_causes: [
      {
        title: "Dirty filter",
        explanation: "A clogged filter reduces cooling and airflow.",
        likelihood_label: "medium",
      },
    ],
    safe_checks: ["Clean the filter with the appliance powered off."],
    urgency: "low",
    safety_warnings: ["Do not open electrical panels."],
    recommended_next_steps: ["Contact a technician if it persists."],
    professional_help_recommended: false,
    disclaimer: "Advisory only, not a confirmed diagnosis.",
  },
});

function detail(messages: ConversationMessage[] = [message()]): ConversationDetail {
  return { ...conversation, message_count: messages.length, messages };
}

interface StubOptions {
  conversations?: Conversation[];
  messages?: ConversationMessage[];
  unavailable?: boolean;
}

function stubConversationApi(options: StubOptions = {}) {
  let conversations = (options.conversations ?? [conversation]).map((item) => ({
    ...item,
  }));

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const path = url.pathname;

    if (path.endsWith("/v1/auth/me")) {
      return jsonResponse(memberUser);
    }

    if (path.endsWith("/v1/conversations") && method === "GET") {
      const items = conversations.slice(0, 10);
      return jsonResponse({
        items,
        total: items.length,
        retention_limit: 10,
        retention_notice:
          "Only your latest 10 AI troubleshooting conversations are retained. Creating an 11th conversation permanently removes the oldest one.",
      });
    }

    if (path.endsWith("/v1/conversations") && method === "POST") {
      const created = { ...conversation, id: "conv-new", title: "Troubleshooting session" };
      conversations = [created, ...conversations];
      return jsonResponse({ ...created, messages: [] }, 201);
    }

    if (path.endsWith("/v1/conversations/conv-1") && method === "GET") {
      return jsonResponse(detail(options.messages));
    }

    if (path.endsWith("/v1/conversations/conv-1/exchange") && method === "POST") {
      if (options.unavailable) {
        return errorResponse(
          "AI diagnosis is temporarily unavailable.",
          503,
          "AI_UNAVAILABLE",
        );
      }
      const diagnosis: Diagnosis = diagnosisFixture({ id: "diagnosis-1" });
      const exchange: ConversationExchange = {
        user_message: message({ id: "message-3" }),
        assistant_message: assistant,
        diagnosis,
      };
      return jsonResponse(exchange, 201);
    }

    if (path.includes("/v1/conversations/") && method === "DELETE") {
      const id = path.split("/").pop();
      conversations = conversations.filter((item) => item.id !== id);
      return new Response(null, { status: 204 });
    }

    return errorResponse("Not found.", 404, "NOT_FOUND");
  });

  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("test-token");
  return fetchMock;
}

describe("AI conversations", () => {
  it("lists conversations with the retention notice", async () => {
    stubConversationApi();
    renderApp("/app/conversations");

    expect(
      await screen.findByRole("heading", { level: 1, name: "AI conversations" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("AC not cooling")).toBeInTheDocument();
    expect(screen.getByText(/latest 10 AI troubleshooting conversations/i)).toBeInTheDocument();
  });

  it("continues a conversation and shows structured assistant guidance", async () => {
    const fetchMock = stubConversationApi();
    const user = userEvent.setup();
    renderApp("/app/conversations/conv-1");

    expect(await screen.findByText("AC not cooling")).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("Your message"),
      "It also makes a rattling noise.",
    );
    await user.click(screen.getByRole("button", { name: /send/i }));

    expect(
      await screen.findByText("Restricted airflow is a likely contributor."),
    ).toBeInTheDocument();
    expect(screen.getByText("Dirty filter")).toBeInTheDocument();
    expect(
      screen.getByText("Clean the filter with the appliance powered off."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Contact a technician if it persists."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /view full guidance/i }),
    ).toHaveAttribute("href", "/app/diagnoses/diagnosis-1");

    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/conversations/conv-1/exchange") &&
          init?.method === "POST",
      ),
    ).toBe(true);
  });

  it("shows an honest error and keeps the draft when AI is unavailable", async () => {
    stubConversationApi({ unavailable: true });
    const user = userEvent.setup();
    renderApp("/app/conversations/conv-1");

    await screen.findByText("AC not cooling");
    await user.type(screen.getByLabelText("Your message"), "Still not cooling.");
    await user.click(screen.getByRole("button", { name: /send/i }));

    expect(await screen.findByText("AI guidance is unavailable")).toBeInTheDocument();
    expect(screen.getByLabelText("Your message")).toHaveValue("Still not cooling.");
  });

  it("labels deterministic safety-only guidance and surfaces hazard warnings", async () => {
    const safetyOnly = message({
      id: "message-safety",
      role: "assistant",
      content: "Potential safety hazard detected from the described symptoms.",
      diagnosis_id: "diagnosis-safety",
      urgency: "emergency",
      safety_flags: ["smoke"],
      ai_generated: false,
      ai_response: {
        ...assistant.ai_response!,
        summary: "Potential safety hazard detected from the described symptoms.",
        urgency: "emergency",
        safety_warnings: ["Smoke is a fire hazard. Leave the area and call emergency services."],
      },
    });
    stubConversationApi({ messages: [message(), safetyOnly] });
    renderApp("/app/conversations/conv-1");

    expect(
      await screen.findByText(/Deterministic safety-only guidance/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Safety notice")).toBeInTheDocument();
    expect(
      screen.getByText(/Smoke is a fire hazard\. Leave the area/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Screening detected: smoke/)).toBeInTheDocument();
  });

  it("deletes a conversation only after confirmation", async () => {
    const fetchMock = stubConversationApi();
    const user = userEvent.setup();
    renderApp("/app/conversations");

    await screen.findByText("AC not cooling");
    await user.click(screen.getByRole("button", { name: "Delete AC not cooling" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this conversation?" });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete conversation" }),
    );

    expect(await screen.findByText("Conversation deleted")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith("/v1/conversations/conv-1") &&
          init?.method === "DELETE",
      ),
    ).toBe(true);
  });
});
