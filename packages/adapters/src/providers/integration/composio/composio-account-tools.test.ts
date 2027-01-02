import type { AdapterContext, ConnectorEvent } from "@rakazo/adapter-kit";
import { describe, expect, it, vi } from "vitest";
import { composioAccountTools } from "./composio-account-tools.js";
import { ComposioConnector } from "./composio-connector.js";
import { FakeComposioClient } from "./composio-fake.js";

describe("shared account tools", () => {
  it("discovers slug-scoped tools during a directory outage without executing unpinned", async () => {
    const context: AdapterContext = {
      operationId: "discover",
      traceId: "discover",
      userId: "user",
      spaceId: "space",
      signal: new AbortController().signal,
      connectedConnections: [
        {
          id: "connection",
          connectorId: "composio",
          organizationId: "team",
          externalId: "example",
          providerRef: "example",
          displayName: "Example",
        },
      ],
    };
    const sessionFor = vi.fn();
    const accountTools = composioAccountTools(
      async () => [
        { name: "list_items", description: "List items", inputSchema: { type: "object" } },
      ],
      sessionFor,
      async () => undefined,
      async (_tool, args) => args,
    );
    const [tool] = await accountTools.discoverTools(context);
    expect(tool?.route?.connectionId).toBe("connection");
    const result = await accountTools
      .execute(
        {
          tool: tool!.name,
          route: tool!.route,
          args: {},
          executionId: "call",
        },
        context,
      )
      [Symbol.asyncIterator]()
      .next();
    expect(result.value).toMatchObject({ type: "error" });
    expect(sessionFor).not.toHaveBeenCalled();
  });
});

it("executes a scoped Drive route using the selected personal account", async () => {
  const client = new FakeComposioClient();
  const userId = "user";
  const selected = client.connect(userId, "googledrive");
  const sibling = client.connect(userId, "googledrive");
  const connector = new ComposioConnector({ client });
  const context: AdapterContext = {
    operationId: "scoped-drive",
    traceId: "scoped-drive",
    userId,
    spaceId: "space",
    signal: new AbortController().signal,
    connectedConnections: [selected, sibling].map((ref) => ({
      id: `connection-${ref}`,
      connectorId: "composio",
      externalId: "googledrive",
      providerRef: ref,
      displayName: "Drive",
    })),
  };
  const tools = await connector.discoverTools(context);
  const tool = tools.find(({ route }) => route?.connectionId === `connection-${selected}`)!;
  const events = [];
  for await (const event of connector.execute(
    { tool: tool.name, route: tool.route, args: {}, executionId: "scoped-drive" },
    context,
  )) {
    events.push(event);
  }
  expect(events).toEqual([expect.objectContaining({ type: "result" })]);
  expect(client.created.at(-1)).toMatchObject({
    userId,
    config: { connectedAccounts: { GOOGLEDRIVE: [selected] } },
  });
});

describe("a call that ends without a result", () => {
  function cancellableDrive() {
    const client = new FakeComposioClient();
    const ref = client.connect("user", "googledrive");
    const abort = new AbortController();
    const context: AdapterContext = {
      operationId: "cancelled",
      traceId: "cancelled",
      userId: "user",
      spaceId: "space",
      signal: abort.signal,
      connectedConnections: [
        {
          id: "connection",
          connectorId: "composio",
          externalId: "googledrive",
          providerRef: ref,
          displayName: "Drive",
        },
      ],
    };
    const sent: Array<{ tool: string; signal?: AbortSignal }> = [];
    let respond = async (): Promise<void> => {};
    const create = client.create.bind(client);
    client.create = async (...request) => {
      const session = await create(...request);
      // Changed in place so a reused session records its calls too.
      session.execute = async (tool, _args, _options, requestOptions) => {
        sent.push({ tool, signal: requestOptions?.signal });
        await respond();
        return { data: {}, error: null, logId: `log-${sent.length}`, resultType: "completed" };
      };
      return session;
    };
    return {
      abort,
      client,
      context,
      sent,
      connector: new ComposioConnector({ client }),
      onSend: (next: () => Promise<void>) => {
        respond = next;
      },
    };
  }

  it("sends no further batch calls and leaves the outcome unsettled", async () => {
    const { abort, connector, context, onSend, sent } = cancellableDrive();
    onSend(async () => abort.abort());
    const events: ConnectorEvent[] = [];
    const running = (async () => {
      for await (const event of connector.execute(
        {
          tool: "COMPOSIO_MULTI_EXECUTE_TOOL",
          args: {
            tools: [
              // A folder listing is sent on its own, before the rest of the batch.
              { tool_slug: "DROPBOX_LIST_FILES_IN_FOLDER", arguments: { path: "/Invoices" } },
              { tool_slug: "GOOGLEDRIVE_CREATE_FILE", arguments: {} },
            ],
          },
          executionId: "cancelled-batch",
        },
        context,
      )) {
        events.push(event);
      }
    })();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    expect(sent.map(({ tool }) => tool)).toEqual(["DROPBOX_LIST_FILES_IN_FOLDER"]);
    expect(events).toEqual([expect.objectContaining({ type: "error", logIds: ["log-1"] })]);
  });

  it("cancels a selected account's call in flight", async () => {
    const { abort, connector, context, onSend, sent } = cancellableDrive();
    const account = context.connectedConnections![0]!;
    const route = {
      connectorId: "composio",
      connectionId: account.id,
      resourceId: account.externalId,
      resourceRevision: account.providerRef,
      toolName: "GOOGLEDRIVE_CREATE_FILE",
    };
    onSend(async () => {
      abort.abort();
      sent[0]!.signal?.throwIfAborted();
    });
    const running = (async () => {
      for await (const _event of connector.execute(
        { tool: route.toolName, route, args: {}, executionId: "cancelled-call" },
        context,
      )) {
        // The error is reported before the cancellation is rethrown.
      }
    })();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    expect(sent).toEqual([expect.objectContaining({ signal: abort.signal })]);
  });

  async function failedMessages(
    drive: ReturnType<typeof cancellableDrive>,
    tool: string,
  ): Promise<string[]> {
    const account = drive.context.connectedConnections![0]!;
    const route = {
      connectorId: "composio",
      connectionId: account.id,
      resourceId: account.externalId,
      resourceRevision: account.providerRef,
      toolName: tool,
    };
    const messages: string[] = [];
    for (const call of [
      { tool, args: {}, executionId: "session-call" },
      { tool, route, args: {}, executionId: "account-call" },
    ]) {
      for await (const event of drive.connector.execute(call, drive.context)) {
        if (event.type === "error") messages.push(event.message);
      }
    }
    return messages;
  }

  // As the SDK throws it: the client's error, which has the status, is the cause.
  const sdkError = (status?: number) =>
    new Error("Error executing the tool", {
      cause: Object.assign(new Error("failed"), { status, headers: undefined }),
    });
  const named = (name: string) => Object.assign(new Error("failed"), { name });

  it.each([
    ["no answer", sdkError(), true],
    ["a server error", sdkError(503), true],
    ["a reply cut off halfway", new Error("Error", { cause: new TypeError("terminated") }), true],
    ["a rate limit", sdkError(429), false],
    ["a rejected request", sdkError(400), false],
    ["a request for approval", named("ComposioToolInputRequiredError"), false],
  ])("says whether a sent call may have run after %s", async (_label, error, warned) => {
    const drive = cancellableDrive();
    drive.onSend(async () => {
      throw error;
    });

    const messages = await failedMessages(drive, "GOOGLEDRIVE_CREATE_FILE");

    expect(drive.sent).toHaveLength(2);
    expect(messages.map((message) => message.includes("may have run"))).toEqual([warned, warned]);
  });

  it("does not say so when no action was sent", async () => {
    const drive = cancellableDrive();
    drive.onSend(async () => {
      throw sdkError();
    });
    const [search] = await failedMessages(drive, "COMPOSIO_SEARCH_TOOLS");
    expect(search).not.toContain("may have run");

    const unreachable = cancellableDrive();
    unreachable.client.create = async () => {
      throw sdkError();
    };
    const messages = await failedMessages(unreachable, "GOOGLEDRIVE_CREATE_FILE");
    expect(messages).toHaveLength(2);
    expect(messages.join()).not.toContain("may have run");
  });
});
