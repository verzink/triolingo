import { $ } from "bun";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";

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

if (import.meta.main) {
  const repo = dirname(import.meta.dirname);
  const library = join(homedir(), "Library");
  const plistFile = join(library, "LaunchAgents", `${label}.plist`);
  const logFile = join(library, "Logs", "Triolingo", "server.log");
  const domain = `gui/${userInfo().uid}`;
  const service = `${domain}/${label}`;
  const command = process.argv[2];

  try {
    if (command === "install") {
      const bun = Bun.which("bun");
      if (bun === null) {
        throw new Error("Couldn't find bun on the PATH");
      }
      await $`bun run build`.cwd(repo);
      mkdirSync(dirname(logFile), { recursive: true });
      mkdirSync(dirname(plistFile), { recursive: true });
      writeFileSync(plistFile, launchAgentPlist({ bun, repo, logFile }));
      await $`launchctl bootout ${service}`.nothrow().quiet();
      await $`launchctl bootstrap ${domain} ${plistFile}`;
      console.log(
        `triolingo starts at http://localhost:8787 now and whenever you log in. If the page doesn't open, see ${logFile}`,
      );
    } else if (command === "uninstall") {
      await $`launchctl bootout ${service}`.nothrow().quiet();
      rmSync(plistFile, { force: true });
      console.log("triolingo has stopped and no longer starts when you log in.");
    } else {
      console.error("Usage: bun scripts/launch-agent.ts install|uninstall");
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
