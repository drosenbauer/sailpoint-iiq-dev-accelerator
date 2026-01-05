import * as vscode from "vscode";
import { SECTION_CONF } from "./constants";

/**
 * Feature to monitor environment interaction and switch to a safe environment
 * after the user has not interacted with the environment for a configured period.
 */
export class SafetyManager {
  /**
   * Timer to track inactivity period
   */
  private inactivityTimer: NodeJS.Timeout | null = null;

  /**
   * Timestamp of the last recorded activity
   */
  private lastActivityTime: number = Date.now();

  /**
   * Flag to indicate if a warning has been shown for the current inactivity period
   */
  private warningShown: boolean = false;

  constructor(private onTimeoutSwitch: (safeEnv: string) => Promise<void>) {
    this.startInactivityCheck();
  }

  recordActivity(activityDesc?: string): void {
    console.debug("Activity recorded, resetting inactivity timer " + (activityDesc ? " (" + activityDesc + ")" : ""));
    this.lastActivityTime = Date.now();
    this.warningShown = false;
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
    }
    this.startInactivityCheck();
  }

  private startInactivityCheck(): void {
    const timeoutMinutes = vscode.workspace
      .getConfiguration(SECTION_CONF)
      .get<number>("inactivityTimeout", 15);

    this.inactivityTimer = setTimeout(async () => {
      await this.checkAndActOnTimeout();
    }, timeoutMinutes * 60 * 1000);
  }

  private async checkAndActOnTimeout(): Promise<void> {
    const config = vscode.workspace.getConfiguration(SECTION_CONF);
    const sensitiveEnvs = config.get<string[]>("sensitiveEnvironments", []);
    const safeEnv = config.get<string>("safeEnvironment", "");
    const enableWarning = config.get<boolean>("enableTimeoutWarning", true);

    const currentEnv = config.get<string>("environment", "");

    console.debug("Inactivity timeout reached after last activity at " + new Date(this.lastActivityTime).toLocaleString());

    // Check if current environment is sensitive
    if (!sensitiveEnvs.includes(currentEnv)) {
      console.debug("Inactivity timeout reached, but current environment is not sensitive.");
      return;
    }

    if (safeEnv) {
      console.warn(
        "Inactivity timeout reached on sensitive environment. Switching to safe environment: " +
          safeEnv
      );

      await this.onTimeoutSwitch(safeEnv);
      vscode.window.showInformationMessage(
        `✅ Switched to safe environment: ${safeEnv}`
      );
    } else {
      // No safe environment configured, just warn
      if (enableWarning && !this.warningShown) {
        console.debug("No safe environment configured, but current environment is sensitive. Showing warning.");
        this.warningShown = true;
        vscode.window
          .showWarningMessage(
            `⚠️ No activity detected on sensitive environment "${currentEnv}" for ${config.get<number>(
              "inactivityTimeout"
            )} minutes. ` + `Consider switching to a safe environment.`,
            "Switch Environment"
          )
          .then((selection) => {
            console.debug("User selected: " + selection);
            if (selection === "Switch Environment") {
              vscode.commands.executeCommand("iiq-dev-accelerator.switchEnv");
            }
          });
      }
      this.startInactivityCheck();
      return;
    }
  }

  public updateCurrentEnvironment(env: string): void {
    this.warningShown = false;
    this.recordActivity();
  }

  public dispose(): void {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
    }
  }
}
