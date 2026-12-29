# GummerVTT

## Development efficiency and usage

Treat context and model usage as limited resources. Prioritize implementation
quality while minimizing redundant exploration, verification and tool output.

### Investigation

- Read relevant documentation once per task.
- Establish a working understanding of the architecture before editing.
- Reuse information already obtained during the current task.
- Avoid repeatedly reading the same files or overlapping source ranges
  unless changes or new evidence require it.
- Prefer targeted searches and concise tool output.
- Avoid dumping entire large files, generated assets, dependency trees,
  logs or successful test output into context.

### Implementation

- Plan related changes together and implement them in coherent batches.
- Avoid repeatedly alternating between small edits, broad investigation
  and full verification.
- Preserve existing architecture and reuse established patterns.
- Avoid unrelated cleanup, speculative improvements and scope expansion.
- Do not use subagents unless explicitly requested.

### Testing

- Run a baseline test suite when useful for identifying existing failures.
- During development, prefer targeted tests for affected functionality.
- Run the complete test suite and production build once after the
  implementation is substantially complete.
- Repeat full verification only when justified by subsequent changes
  or failures.
- Capture verbose test output to temporary files and inspect summaries
  and failures only.
- Do not repeatedly verify unchanged behavior.

### Browser verification

- Prefer automated regression tests for application logic.
- Use browser verification for interactions that require a real browser.
- Consolidate browser checks into reusable scripts and sessions.
- Avoid restarting browsers or recreating test campaigns unnecessarily.
- Take screenshots only when visual inspection is relevant or requested.

### Completion

- Perform one focused final review against the original requirements.
- Fix concrete defects discovered during review.
- Avoid open-ended refinement once requirements are satisfied.
- Report verified functionality, remaining limitations and untested
  scenarios honestly.
- These efficiency guidelines must not prevent necessary verification
  or leave requested functionality knowingly incomplete.
