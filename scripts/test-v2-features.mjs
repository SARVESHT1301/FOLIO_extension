import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";

const PORT = 3099;
let authToken = "";

function request(path, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: "127.0.0.1",
      port: PORT,
      path,
      headers: {
        Authorization: authToken ? `Bearer ${authToken}` : "",
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    };

    const req = http.request(opts, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });

    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

async function waitForServer(retries = 30) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await request("/api/auth/me", { method: "GET" }).catch(() => null);
      if (res && (res.status === 200 || res.status === 401 || res.status === 404)) {
        return;
      }
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Server failed to respond within timeout");
}

async function main() {
  console.log("=== Starting Folio Server for Verification ===");
  const serverProc = spawn("node", [path.join(process.cwd(), "server", "index.js")], {
    stdio: "inherit",
    env: { ...process.env, PORT: String(PORT) },
  });

  const cleanup = () => {
    serverProc.kill();
  };

  process.on("exit", cleanup);
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  try {
    await waitForServer();
    console.log("=== Connected to Folio Server ===");

    // 0. Sign up or login test user
    const userPayload = {
      name: "Folio Tester",
      email: `tester_${Date.now()}@folio.app`,
      password: "TestPassword123!",
    };
    const signupRes = await request("/api/auth/signup", { method: "POST" }, userPayload);
    if (signupRes.status !== 201 || !signupRes.body?.token) {
      throw new Error(`Signup failed: ${JSON.stringify(signupRes.body)}`);
    }
    authToken = signupRes.body.token;
    console.log(`[0] Authenticated test user: ${userPayload.email}`);

    // 1. Clean test clipboard
    await request("/api/clipboard", { method: "DELETE" });

    // 2. Insert item with metadata
    const insertPayload = {
      kind: "text",
      content: "Verify Folio v2 Deduplication & Tasks Feature Set",
      sourceUrl: "https://example.com/docs/folio",
      sourceTitle: "Folio Docs",
      captureMethod: "selection",
      tags: ["#testing", "#v2"],
    };

    const res1 = await request("/api/clipboard", { method: "POST" }, insertPayload);
    console.log(`[1] Insert item: status ${res1.status}`);
    if (res1.status !== 201 || !res1.body?.item?.id) {
      throw new Error(`Insert failed: ${JSON.stringify(res1.body)}`);
    }
    const createdItem = res1.body.item;
    console.log(`    Created Item ID: ${createdItem.id}, Hash: ${createdItem.contentHash}, Tags: ${JSON.stringify(createdItem.tags)}`);

    // 3. Duplicate check without force
    const resDup = await request("/api/clipboard", { method: "POST" }, insertPayload);
    console.log(`[2] Duplicate check: status ${resDup.status}, duplicate=${resDup.body?.duplicate}`);
    if (!resDup.body?.duplicate) {
      throw new Error(`Expected duplicate=true but got: ${JSON.stringify(resDup.body)}`);
    }

    // 4. Duplicate insert with force=true
    const resForce = await request("/api/clipboard", { method: "POST" }, { ...insertPayload, force: true });
    console.log(`[3] Force duplicate check: status ${resForce.status}`);
    if (resForce.status !== 201) {
      throw new Error(`Expected status 201 on force duplicate`);
    }

    // 5. Update tags
    const newTags = ["#production", "#verified", "#release"];
    const resTags = await request(`/api/clipboard/${createdItem.id}/tags`, { method: "PATCH" }, { tags: newTags });
    console.log(`[4] Update tags: status ${resTags.status}, tags=${JSON.stringify(resTags.body?.item?.tags)}`);
    if (!resTags.body?.item?.tags?.includes("#verified")) {
      throw new Error(`Failed to update tags properly`);
    }

    // 6. Convert to Task
    const dueAt = new Date(Date.now() + 3600000).toISOString();
    const resTask = await request(
      `/api/clipboard/${createdItem.id}/convert-to-task`,
      { method: "POST" },
      { title: "Converted Task From Clipboard", dueAt }
    );
    console.log(`[5] Convert to Task: status ${resTask.status}`);
    if (resTask.status !== 201 || resTask.body?.task?.sourceClipboardId !== createdItem.id) {
      throw new Error(`Task conversion failed: ${JSON.stringify(resTask.body)}`);
    }
    console.log(`    Created Task ID: ${resTask.body.task.id}, Title: "${resTask.body.task.title}", Due: ${resTask.body.task.dueAt}`);

    // 7. Test download with strip_urls
    const resExportRedacted = await request(
      "/api/clipboard/download?type=text&format=txt&strip_urls=true",
      { method: "GET" }
    );
    console.log(`[6] Redacted Export: status ${resExportRedacted.status}`);
    if (typeof resExportRedacted.body === "string" && resExportRedacted.body.includes("https://example.com")) {
      throw new Error(`Export contained stripped URL: ${resExportRedacted.body}`);
    }
    console.log("    Redaction verified: source URLs stripped cleanly from text export.");

    // Clean up test data
    await request("/api/clipboard", { method: "DELETE" });
    await request(`/api/tasks/${resTask.body.task.id}`, { method: "DELETE" });

    console.log("\n>>> ALL FOLIO V2 ENDPOINT CHECKS PASSED PERFECTLY! <<<");
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error("Test error:", err);
  process.exit(1);
});
