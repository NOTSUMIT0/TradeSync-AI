# Contributing to TradeSync AI

This document defines the development workflow and coding
standards followed by Team Token Exhausted.

## Development Workflow

1. Synchronize the local main branch with the remote repository.
2. Create a dedicated branch for the assigned task.
3. Implement the feature or fix.
4. Run relevant tests and review the changes.
5. Commit changes with a descriptive message.
6. Push the branch and create a pull request.
7. Address review feedback before merging into main.

## Branch Naming

Use descriptive branch names based on the type of work.

| Prefix | Purpose |
| --- | --- |
| feature/ | New functionality |
| fix/ | Bug fixes |
| refactor/ | Code improvements |
| docs/ | Documentation |
| test/ | Testing |
| chore/ | Project configuration |

Examples:

- feature/trade-matching
- feature/document-extraction
- fix/invalid-settlement-date
- docs/system-architecture

## Commit Messages

Follow the Conventional Commits format:

    type: short description

Supported commit types:

- feat: New functionality
- fix: Bug fixes
- docs: Documentation changes
- refactor: Code restructuring
- test: Test additions or updates
- chore: Project maintenance
- ci: Continuous integration changes
- perf: Performance improvements

Examples:

    feat: implement trade validation
    fix: handle duplicate confirmations
    test: add price discrepancy tests

## Backend Standards

- Follow PEP 8 naming conventions.
- Use type hints for function parameters and return values.
- Separate API routes, business logic, and database operations.
- Use Decimal for monetary calculations.
- Validate external inputs before processing.
- Handle exceptions explicitly.
- Write tests for critical business logic.

## Frontend Standards

- Use TypeScript for application code.
- Prefer reusable and focused components.
- Separate API communication from UI components.
- Handle loading, error, and empty states.
- Follow the shared design system.
- Avoid hardcoded application statistics.

## Security and Data Handling

- Never commit credentials, API keys, or access tokens.
- Use environment variables for sensitive configuration.
- Do not commit private financial documents.
- Use synthetic or authorized datasets.
- Enforce authorization on the backend.
- Preserve original trade records and audit history.
- Require human approval for sensitive financial corrections.

## Pull Requests

Every pull request should include:

- A clear description of the changes.
- The reason for the implementation.
- Relevant testing information.
- Known limitations, if applicable.

At least one teammate should review significant changes
before they are merged into main.

## Definition of Done

A task is considered complete when:

- The implementation meets its requirements.
- Relevant tests pass.
- Code has been reviewed.
- Documentation is updated where necessary.
- No secrets or unrelated files are included.
- The changes are merged into the main branch.