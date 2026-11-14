import { join } from "node:path";

const label = "com.triolingo.server";

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function xml(template: TemplateStringsArray, ...values: string[]): string {
  return String.raw({ raw: template }, ...values.map(escapeXml));
}

export function launchAgentPlist({
  bun,
  repo,
  logFile,
}: {
  bun: string;
  repo: string;
  logFile: string;
}): string {
  const server = join(repo, "apps", "server");
  return xml`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${bun}</string>
    <string>--env-file=${join(repo, ".env")}</string>
    <string>${join(server, "src", "main.ts")}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${server}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${logFile}</string>
  <key>StandardErrorPath</key>
  <string>${logFile}</string>
</dict>
</plist>
`;
}
