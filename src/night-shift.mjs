import { readFile } from "node:fs/promises";
import {
  agentStep, defineWorkflow, inputStep, OmegaRuntime, outputStep,
  ProviderRegistry, tool, ToolRegistry, toolStep
} from "@future-agi/omega-core";
import { preparePatch, verifyPatch } from "./prepare-patch.mjs";
import { runCheckpointed } from "./run-checkpointed.mjs";
import { planFlags } from "./flag-plan.mjs";
import { readMainGate } from "./sonar.mjs";

const approvalsUrl = new URL("../sample-app/flags/approvals.json", import.meta.url);
const candidate = "{{nodes.scan.content.candidate}}";

export async function runNightShift({
  directory, model, tirionBin, resume = false, prepare = preparePatch,
  verify = verifyPatch, gate = () => readMainGate()
}) {
  const scout = {
    id: "scout", name: "Scout", model: model.id, tools: [],
    instructions: "Explain the flag selection and what behaviour must remain. Use only the supplied facts."
  };
  const reviewer = {
    id: "reviewer", name: "Reviewer", model: model.id, tools: [],
    instructions: "Write two sentences from the supplied results. The SonarQube verdict is for main; the disposable patch awaits its own analysis."
  };
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "read_main_gate", description: "Read the public SonarQube main-branch gate",
    inputSchema: {}, annotations: { readOnly: true },
    execute: () => gate()
  }));
  tools.register(tool({
    name: "read_snapshot", description: "Select the first retirement approved at the start of the shift",
    inputSchema: {}, annotations: { readOnly: true },
    execute: async () => {
      const plan = planFlags(JSON.parse(await readFile(approvalsUrl, "utf8")), { minutesSinceStart: 0 });
      const [first] = plan.due;
      return { candidate: first ? { name: first.name, enabled: first.keep } : null, ...plan };
    }
  }));
  tools.register(tool({
    name: "prepare_patch", description: "Ask Tirion to prepare a constrained checkout patch",
    annotations: { idempotent: true },
    execute: ({ candidate, mainGate }) => mainGate === "failed"
      ? { status: "skipped", reason: "The Night Shift main-branch quality gate failed" }
      : prepare({ directory, tirionBin, candidate })
  }));
  tools.register(tool({
    name: "verify_patch", description: "Verify the selected flag was removed and the checkout test passes",
    annotations: { idempotent: true },
    execute: ({ candidate, status }) => status === "prepared"
      ? verify({ directory, candidate })
      : { status: "skipped", reason: "There was no prepared patch to verify" }
  }));
  tools.register(tool({
    name: "assemble_report", description: "Collect the observed results and the reviewer summary",
    annotations: { readOnly: true },
    execute: ({ scan, preparation, verification, summary, mainGate }) => ({
      scan, preparation, verification, summary, sonarQube: { main: mainGate, patch: "pending" }
    })
  }));

  const workflow = defineWorkflow({
    id: "flag-cleanup-night-shift",
    name: "Flag Cleanup Night Shift",
    steps: [
      inputStep(),
      toolStep("scan", "read_snapshot"),
      toolStep("main_gate", "read_main_gate"),
      agentStep("scout", scout, { input: "Explain this selection: {{nodes.scan.content}}" }),
      toolStep("patch", "prepare_patch", {
        arguments: { candidate, mainGate: "{{nodes.main_gate.content.status}}" }
      }),
      toolStep("verify", "verify_patch", {
        arguments: { candidate, status: "{{nodes.patch.content.status}}" }
      }),
      agentStep("reviewer", reviewer, {
        input: "Scout: {{nodes.scout.content}}. Patch: {{nodes.patch.content}}. Tests: {{nodes.verify.content}}. Main gate: {{nodes.main_gate.content}}."
      }),
      toolStep("report", "assemble_report", {
        arguments: {
          scan: "{{nodes.scan.content}}",
          preparation: "{{nodes.patch.content}}",
          verification: "{{nodes.verify.content}}",
          summary: "{{nodes.reviewer.content}}",
          mainGate: "{{nodes.main_gate.content}}"
        }
      }),
      outputStep("final", { inputFrom: "nodes.report.content" })
    ]
  }).workflow;

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  return runCheckpointed({ directory, workflow, runtime, agents: [scout, reviewer], input: {}, resume });
}
