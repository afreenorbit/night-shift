import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentWorkflowRunner, FileOmegaDurableTaskJournalStore } from "@future-agi/omega-core";

/**
 * Runs `workflow` with its checkpoint, tool journal and event log in `directory`. With `resume`, it continues
 * from the saved checkpoint (or starts again from the saved input when no step had finished). `onEvent`, when
 * given, sees every workflow event after it is logged; an error it throws is ignored.
 */
export async function runCheckpointed({ directory, workflow, runtime, agents, input, resume, onEvent }) {
  await mkdir(directory, { recursive: true });
  const checkpointPath = join(directory, "checkpoint.json");
  const eventsPath = join(directory, "events.jsonl");
  const inputPath = join(directory, "input.json");
  const journal = {
    store: new FileOmegaDurableTaskJournalStore(join(directory, "tools.json")),
    runId: workflow.id
  };

  const runner = new AgentWorkflowRunner({
    runtime,
    agents,
    journal,
    onCheckpoint: async (checkpoint) => {
      const temporaryPath = `${checkpointPath}.${process.pid}.tmp`;
      await writeFile(temporaryPath, JSON.stringify(checkpoint), { mode: 0o600 });
      await rename(temporaryPath, checkpointPath);
    },
    onEvent: async (event) => {
      if (event.kind === "workflow.model.stream") return;
      const entry = {
        at: event.timestamp,
        event: event.kind,
        run: event.workflowRunId,
        step: event.nodeId,
        next: event.checkpoint?.nextNodeIds
      };
      await appendFile(eventsPath, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
      if (onEvent) {
        try {
          await onEvent(event);
        } catch {
          // A broken listener must not stop the workflow.
        }
      }
    }
  });

  if (resume) {
    let checkpoint;
    try {
      checkpoint = JSON.parse(await readFile(checkpointPath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const initialInput = JSON.parse(await readFile(inputPath, "utf8"));
      return runner.run(workflow, { input: initialInput });
    }
    return runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint });
  }
  await writeFile(inputPath, JSON.stringify(input), { flag: "wx", mode: 0o600 });
  return runner.run(workflow, { input });
}
