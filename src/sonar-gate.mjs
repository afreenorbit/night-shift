export async function readMainGate(projectKey, request = fetch) {
  if (!projectKey) {
    return { status: "pending", reason: "Set SONAR_PROJECT_KEY to read the public main-branch gate" };
  }
  const params = new URLSearchParams({ projectKey, branch: "main" });
  const dashboard = new URL("https://sonarcloud.io/summary/overall");
  dashboard.search = new URLSearchParams({ id: projectKey, branch: "main" }).toString();
  try {
    const response = await request(`https://sonarcloud.io/api/qualitygates/project_status?${params}`, {
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) {
      return { status: "pending", url: dashboard.href, reason: `SonarQube returned HTTP ${response.status}` };
    }
    const { projectStatus } = await response.json();
    const rawStatus = projectStatus?.status;
    if (rawStatus === "OK") return { status: "passed", url: dashboard.href };
    if (rawStatus === "ERROR" || rawStatus === "WARN") {
      const metrics = (projectStatus.conditions ?? [])
        .filter(({ status }) => status === "ERROR" || status === "WARN")
        .map(({ metricKey }) => metricKey);
      return { status: "failed", url: dashboard.href, metrics };
    }
    return { status: "pending", url: dashboard.href, reason: "SonarQube has no main-branch verdict yet" };
  } catch {
    return { status: "pending", url: dashboard.href, reason: "SonarQube could not be reached" };
  }
}
