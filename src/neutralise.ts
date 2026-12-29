// What the action and the CLI print outside the scorecard quotes scanners
// and inputs, and a workflow runner reads commands from any output.

// The runner reads the older `##[command]` form anywhere in a line, so
// break that token.
export function neutralise(text: string): string {
  return text.replaceAll('##[', '## [');
}

// Text for one line of the log. Printed after a prefix of our own, it
// cannot start a line with `::`, the other command form.
export function logLine(text: string): string {
  return neutralise(text.replace(/[\r\n]+/g, ' '));
}
