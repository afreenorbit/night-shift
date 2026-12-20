import { readFile } from "node:fs/promises";
import {
  agentStep, defineWorkflow, inputStep, OmegaRuntime, outputStep,
  ProviderRegistry, tool, ToolRegistry, toolStep
} from "@future-agi/omega-core";
import { preparePatch, verifyPatch } from "./prepare-patch.mjs";
import { runCheckpointed } from "./run-checkpointed.mjs";
import { selectCandidate } from "./select-candidate.mjs";

const snapshotUrl = new URL("../fixtures/flagsmith.snapshot.json", import.meta.url);
const candidate = "{{nodes.scan.content.candidate}}";

export async function runNightShift({
  directory, model, tirionBin, resume = false, prepare = preparePatch, verify = verifyPatch
}) {
  const scout = {
    id: "scout", name: "Scout", model: model.id, tools: [],
    instructions: "Explain the flag selection and what behaviour must remain. Use only the supplied facts."
  };
  const reviewer = {
    id: "reviewer", name: "Reviewer", model: model.id, tools: [],
    instructions: "Write two sentences for the maintainer. Use only the supplied results. SonarQube is pending."
  };
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "read_snapshot", description: "Select a retirement candidate from the demo snapshot",
    inputSchema: {}, annotations: { readOnly: true },
    execute: async () => selectCandidate(JSON.parse(await readFile(snapshotUrl, "utf8")))
  }));
  tools.register(tool({
    name: "prepare_patch", description: "Ask Tirion to prepare a constrained checkout patch",
    annotations: { idempotent: true },
    execute: (args) => prepare({ directory, tirionBin, candidate: args.candidate })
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
    execute: ({ scan, preparation, verification, summary }) => ({
      scan, preparation, verification, summary, sonarQube: "pending"
    })
  }));

  const workflow = defineWorkflow({
    id: "flag-cleanup-night-shift",
    name: "Flag Cleanup Night Shift",
    steps: [
      inputStep(),
      toolStep("scan", "read_snapshot"),
      agentStep("scout", scout, { input: "Explain this selection: {{nodes.scan.content}}" }),
      toolStep("patch", "prepare_patch", { arguments: { candidate } }),
      toolStep("verify", "verify_patch", {
        arguments: { candidate, status: "{{nodes.patch.content.status}}" }
      }),
      agentStep("reviewer", reviewer, {
        input: "Scout: {{nodes.scout.content}}. Patch: {{nodes.patch.content}}. Tests: {{nodes.verify.content}}."
      }),
      toolStep("report", "assemble_report", {
        arguments: {
          scan: "{{nodes.scan.content}}",
          preparation: "{{nodes.patch.content}}",
          verification: "{{nodes.verify.content}}",
          summary: "{{nodes.reviewer.content}}"
        }
      }),
      outputStep("final", { inputFrom: "nodes.report.content" })
    ]
  }).workflow;

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  return runCheckpointed({ directory, workflow, runtime, agents: [scout, reviewer], input: {}, resume });
}
