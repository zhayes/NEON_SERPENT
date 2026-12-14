/**
 * CLI entry for `npm run validate:levels`. Imports only the pure TypeScript
 * level layer, so it runs in Node without a browser or bundler globals.
 */
import { campaignLevels } from '../src/game/levels/definitions';
import { formatLevelValidationIssues, validateLevels } from '../src/game/levels/validate';

const issues = validateLevels(campaignLevels);

if (issues.length > 0) {
  process.stderr.write(
    `Level validation failed with ${issues.length} issue(s):\n${formatLevelValidationIssues(issues)}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`Validated ${campaignLevels.length} campaign level(s).\n`);
}
