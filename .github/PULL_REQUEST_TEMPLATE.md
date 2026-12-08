## Summary

<!-- What changed, and why. Link the work item: Closes #<issue> -->

Closes #

**Change type:** <!-- feat / fix / refactor / docs / test / chore -->

**Priority:** <!-- P0 / P1 / P2 / P3 -->

## Acceptance criteria

<!-- Copy from the work item. Each line must be decidable as yes/no. -->

- [ ]
- [ ]

## Out of scope

<!-- What this PR deliberately does not address. -->

## Verification

- [ ] `npm run validate`
- [ ] `npm test`
- [ ] Tested the affected flow in HBuilderX or a target runtime
- [ ] Degradation chain still works (cloud function available / unavailable / offline)
- [ ] No implementation details leak into the user interface (channel names, quota, collection names, raw errors)

## Release impact

- [ ] Cloud functions changed: <!-- list, or "none" -->
- [ ] DB schema changed: <!-- list, or "none" -->
- [ ] Data files regenerated: <!-- yes/no -->
- [ ] Rollback point: <!-- previous tag, or "not yet tagged" -->

## Security

- [ ] No credentials, personal data, or local environment files are included
- [ ] Cloud configuration changes keep secrets in server-side environment variables
- [ ] No new billable external service is introduced
